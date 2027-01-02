/** A P&L asked for in words. The words become a few choices that can be changed one by one. No AI is involved, so the
 *  same words always give the same P&L. Small spelling mistakes are understood; what is not is said. */
import { LAYERS, type Structure } from "@/lib/groups";

export type View = "side" | "summary" | "months";
export type Show = "actual-aop" | "actual" | "aop" | "actual-py" | "plan" | "paper";
export type Spec = {
  /** The id of a grouping, "vertical", or "total" for the company in one column. */ by: string;
  /** Only these, in this order: "<grouping>/<group>", "team/<name>" or the code of a vertical. Empty for all of `by`. */ pick: string[];
  /** Codes of verticals left out. */ except: string[];
  /** The groups shown with their verticals; "*" for all. */ open: string[];
  /** "ftm", "ytd", "fy", or months of the year such as "3,4,5", April being 0. */ period: string;
  show: Show; view: View;
  /** A trial: verticals, by code, in another group of `by`. "" is none. */ moves: Record<string, string>;
};
export const START: Spec = { by: "business", pick: [], except: [], open: [], period: "ytd", show: "actual-aop", view: "side", moves: {} };
/** What a P&L opens with. A Managing Director's opens with their verticals one by one. */
const startOf = (s: Structure): Spec => ({ ...START, by: (!s.only && s.groupings[0]?.id) || "vertical" });
/** Next year's P&L with the paper is planned for the year as a whole. */
export const tidy = (s: Spec): Spec => (s.show === "paper" && s.view !== "months" ? { ...s, period: "fy" } : s);

export type Named = { key: string; name: string; kind: string; units: string[] };
/** Everything that can be asked for by name. */
export function namesOf(s: Structure): Named[] {
  const teams = new Map<string, string[]>();
  for (const v of s.verticals) if (v.team) teams.set(v.team, [...(teams.get(v.team) ?? []), v.id]);
  return [
    ...s.groupings.flatMap((g) => g.groups.map((x) => ({ key: `${g.id}/${x.id}`, name: x.name, kind: g.name, units: x.units }))),
    ...[...teams].map(([name, units]) => ({ key: `team/${name}`, name, kind: "Team", units })),
    ...s.verticals.map((v) => ({ key: v.code, name: v.name, kind: "Vertical", units: [v.id] })),
  ];
}

export const clean = (t: string) => t.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();
const list = (t: string) => t.split("|").map(clean);
const MONTHS = ["april", "may", "june", "july", "august", "september", "october", "november", "december", "january", "february", "march"];
const ALSO: Record<string, string> = { bengaluru: "bangalore", mumbai: "bombay", chennai: "madras", kolkata: "calcutta" };
const PASS = new Set(list("show|me|the|a|an|and|p|l|pl|pnl|profit|loss|statement|of|for|in|on|please|give|want|need|i|we|us|my|our|see|like|this|that|these|those|with|vs|versus|v|against|to|by|wise|each|every|per|all|total|totals|make|create|build|prepare|get|give|will|now|then|only|just|also|as|is|are|from|at|it|its|report|figures|figure|numbers|number|table|view|include|including|included|combined|together|group|groups|side|between|compare|compared|comparison|both|same|plus|line|tag|tags|tagged|unit|units|team|teams|branch|office|which|what|how|do|does|can|you|know|let|main|kindly|share|send|tell|check|display|find|about|regarding|mr|mrs|ms|shri|smt|dr|head|cr|crore|crores|lakh|lakhs|rs|inr"));

type Act = { names?: Named[]; /** What the names are told apart by, where not by their own. */ choices?: string[]; note?: string; branch?: string; by?: string; period?: string; month?: number; /** 0 the quarter in hand, 1 the one before, -1 the latest one with a month that has ended. */ quarter?: number; show?: string; view?: View; /** Lines of the summary. */ line?: boolean; open?: boolean; except?: boolean; /** "start": from April on. */ link?: true | "start"; reset?: boolean; pass?: boolean; /** One word, which a longer phrase that begins with it goes before. */ part?: boolean };

/** The months of the quarter of a month, or of the one before it. */
const quarterOf = (month: number, before: number) => { const q = Math.max(0, Math.floor(month / 3) - before); return [0, 1, 2].map((m) => 3 * q + m); };
/** How far a word may be from the one that was meant. */
const slack = (n: number) => (n < 4 ? 0 : n < 8 ? 1 : 2);
export function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

/** The words that are understood, with what each does. A name comes before a general word. */
function lexicon(s: Structure) {
  const words = new Map<string, Act>(), put = (phrases: string, act: Act) => { for (const p of list(phrases)) if (p && !words.has(p)) words.set(p, act); };
  const names = namesOf(s);
  for (const n of names) put(n.name, { names: [n] });
  for (const v of s.verticals) { const n = names.filter((x) => x.key === v.code); put(`${v.code}|${v.code.replace(/^[A-Z]+(?=CC\d)/i, "")}`, { names: n, part: !/\d/.test(v.code) }); } // a code such as NEW is also a word
  for (const [id, name] of LAYERS) { const n = names.filter((x) => x.key === `business/${id}`); put(n.length ? `${name} business` : `${name}|${name} business`, n.length ? { names: n } : { note: s.only ? `Your login shows your own verticals, not all of ${name}.` : `No vertical belongs to ${name} yet.` }); }
  // A person by one name, as long as only one person has it.
  const one = new Map<string, Named[]>();
  for (const n of names) if (n.kind === "Vertical" || n.key.startsWith("md/")) for (const w of clean(n.name).split(" ")) if (w.length > 2 && !words.has(w)) one.set(w, [...(one.get(w) ?? []), n]);
  for (const [w, who] of one) { const sets = new Set(who.map((n) => n.units.join())); put(w, { names: sets.size === 1 ? [who[0]] : who, part: true }); }
  // A branch stands for the vertical it belongs to. A city alone is the branch named after it, or the only one there.
  const at = new Map<string, { b: string; v: Named }[]>();
  for (const v of s.verticals) for (const b of v.branches) { const n = names.find((x) => x.key === v.code)!; put(b, { branch: b, names: [n] }); for (const w of clean(b).split(" ")) if (w.length > 2) at.set(w, [...(at.get(w) ?? []), { b, v: n }]); }
  for (const [w, all] of at) {
    const own = all.filter((x) => !x.b.includes(" - ") && clean(x.b).startsWith(w)), use = own.length === 1 ? own : all;
    const act: Act = use.length === 1 ? { branch: use[0].b, names: [use[0].v] } : { names: use.map((x) => x.v), choices: use.map((x) => x.b) };
    put(w, act); if (ALSO[w]) put(ALSO[w], act);
  }
  put("by branch|branch wise|branchwise|branches", { note: "The books are not kept by branch, so there is no P&L by branch." });

  put("other than these|other than this|other than them|other than that|others|all others|the rest|rest|remaining", { pass: true });
  put("except|without|excluding|exclude|excl|other than|leave out|leaving out|apart from|minus|not", { except: true });
  put("to|through", { link: true }); put("till|until|upto|up to", { link: "start" });
  put("ftm|for the month|this month|latest month|last month|current month", { period: "ftm" });
  put("ytd|year to date|till date|to date|so far|cumulative|till now", { period: "ytd" });
  put("full year|whole year|entire year|yearly|annual|annually|for the year", { period: "fy" });
  ["0,1,2", "3,4,5", "6,7,8", "9,10,11"].forEach((m, i) => put([`q${i + 1}`, `quarter ${i + 1}`, `${["first", "second", "third", "fourth"][i]} quarter`, ["amj", "jas", "ond", "jfm"][i]].join("|"), { period: m }));
  put("this quarter|current quarter", { quarter: 0 }); put("latest quarter", { quarter: -1 }); put("last quarter|previous quarter", { quarter: 1 });
  put("h1|first half|half year", { period: "0,1,2,3,4,5" }); put("h2|second half", { period: "6,7,8,9,10,11" });
  MONTHS.forEach((m, i) => put(`${m}|${m.slice(0, 3)}${m === "september" ? "|sept" : ""}`, { month: i }));
  put("month by month|month on month|month over month|month wise|monthwise|monthly|mom|by month|every month|each month|trend|months", { view: "months" });
  put("summary|summarised|summarized|at a glance|one line each|totals only|only totals|only total|snapshot", { view: "summary" });
  put("side by side|full p l|detailed p l", { view: "side" });
  put("consultation paper impact|consultation paper|consultation|paper impact|paper|impact|irdai", { show: "paper" });
  put("next year aop|aop next year|next year|coming year|next aop|new aop|next year plan", { show: "plan" });
  put("latest estimate|estimate|estimated|forecast|projection|projected|outlook", { show: "le" });
  put("last year|previous year|prior year|year on year|yoy|py|growth", { show: "py" });
  put("actual|actuals|mis|achieved|achievement", { show: "actual" });
  put("aop|budget|target|plan|planned", { show: "aop" });
  put("variance|variances|difference", { show: "both" });
  put("revenue|ebitda|ebitda margin|margin|margins|cm1|cm2|contribution margin|contribution|performance", { line: true });
  for (const g of s.groupings) if (g.id !== "company") put(`${g.name}|${g.name}s`, { by: g.id });
  put("main businesses|three main business|three businesses|business|businesses|segment|segments", { by: "business" });
  put("md|mds|managing directors", { by: "md" });
  put("by company|company wise|companywise|companies|by entity|entity|entities|legal entity", { by: "company" });
  put("vertical|verticals|director|directors|vertical head|vertical heads|sales head|sales heads|team wise", { by: "vertical" });
  put("with verticals|with vertical|with directors|detail|details|detailed|break up|breakup|breakdown|drill down|expand|expanded|open", { open: true });
  put("consolidated|platform|edme|edme platform|company|whole company|overall|entire company", { by: "total" });
  put("reset|start again|start over|clear", { reset: true });
  for (const w of PASS) put(w, { pass: true });
  return words;
}

type Found = { act: Act; n: number; meant: string };
function find(words: Map<string, Act>, t: string[], i: number): Found | null {
  let part: Found | null = null;
  for (let n = Math.min(5, t.length - i); n > 0; n--) { const p = t.slice(i, i + n).join(" "), act = words.get(p); if (act && !(act.part && n === 1)) return { act, n, meant: p }; if (act) part = { act, n, meant: p }; }
  // Nothing fits as written: the closest of the same number of words, with every number exact. A word of a name
  // stands for the whole name, unless it begins something else ("New" of a person, and "New Team").
  for (let n = Math.min(3, t.length - i); n > (part || t[i].length < 4 ? 1 : 0); n--) {
    const mine = t.slice(i, i + n); let best: Found | null = null, far = 9;
    for (const [p, act] of words) {
      const w = p.split(" "); if (w.length !== n || act.pass) continue;
      const d = w.map((x, k) => (x === mine[k] ? 0 : /\d/.test(x + mine[k]) || distance(x, mine[k]) > slack(x.length) ? 99 : distance(x, mine[k]))).reduce((a, b) => a + b, 0);
      if (d < far) { far = d; best = { act, n, meant: p }; }
    }
    if (best && far < 9) return best;
  }
  return part;
}

export type Answer = { spec: Spec; /** Words that say nothing to it. */ unknown: string[]; /** What the reader should know about the answer. */ notes: string[]; understood: boolean };
export type Books = { fy: string; nextFy: string; prior: boolean; /** The latest month that has ended, 0 for April. */ latest?: number; /** The month in progress. */ running?: number };

/** Reads a question. What it does not mention stays as it is in `now`. */
export function ask(text: string, s: Structure, books: Books, now: Spec = START): Answer {
  const words = lexicon(s), unknown: string[] = [], notes: string[] = [], picks: Named[] = [], left: Named[] = [], shows = new Set<string>(), months: number[] = [];
  let by = "", also = "", period = "", view: View | "" = "", open = false, line = false, except = false, link: boolean | "start" = false, reset = false, hits = 0, afterMonth = false, afterBy = false;
  // "April to September", "Q1 to Q3" and "till June" stand for every month between.
  const addMonths = (m: number[]) => { const from = months.length ? months[months.length - 1] : link === "start" ? -1 : null; if (link && from !== null) for (let x = from + 1; x < m[0]; x++) months.push(x); months.push(...m); link = false; };

  // Financial years first: 2027-28, FY 27-28 or FY28.
  const plain = text.toLowerCase().replace(/p\s*&\s*l/g, " ").replace(/([a-z]{3,9})\s*[-–—]\s*([a-z]{3,9})/g, (m, a, b) => (words.get(a)?.month !== undefined && words.get(b)?.month !== undefined ? `${a} to ${b}` : m))
    .replace(/(?:\bfy\s*'?|\b)(?:20)?(\d\d)\s*[-–\/]\s*(?:20)?(\d\d)\b|\bfy\s*'?(?:20)?(\d\d)\b/g, (m, a, b, end) => {
      const from = end ? Number(end) - 1 : Number(a); if (!end && Number(b) !== from + 1) return m;
      const fy = `FY 20${String(from).padStart(2, "0")}-${String(from + 1).padStart(2, "0")}`; hits++;
      if (fy === books.nextFy && fy !== books.fy) shows.add("next"); else if (fy === books.fy) shows.add("year"); else notes.push(`${fy} is not in this P&L. It has ${books.fy}${books.nextFy !== books.fy ? ` and the AOP of ${books.nextFy}` : ""}.`);
      return " ";
    });
  const parts = plain.replace(/\b([a-z])\./g, "$1 ").split(/[,;+&/\n]|\.\s/).map((x) => clean(x).split(" ").filter(Boolean)), t = parts.flat(), starts = new Set(parts.map((_, k) => parts.slice(0, k).flat().length));
  // What stands directly before a surname: a word that is not known, or the first name of a person. With the surname of
  // somebody else it is a third person, "Anil Rao" where only Meera Rao is known, and nobody's figures are shown for it.
  let run: { typed: string[]; who: string[]; was: number[] } | null = null;
  const begin = (who: string[]) => (run = { typed: [], who, was: [picks.length, left.length, notes.length, unknown.length, hits] });
  const undo = () => { [picks.length, left.length, notes.length, unknown.length, hits] = run!.was; run = null; };
  for (let i = 0; i < t.length; ) {
    if (starts.has(i)) run = null;
    const f = find(words, t, i), typed = t[i];
    // The year after a month, and a loose number as in "3 businesses", say nothing new. "Asset 9" does.
    if (!f) { const word = /^[a-z]+$/.test(typed); if (!word) run = null; else (run ?? begin([])).typed.push(typed); if (!(/^\d{2,4}$/.test(typed) && afterMonth) && !(/^\d$/.test(typed) && !afterBy)) unknown.push(typed); i++; continue; }
    const a = f.act, who = a.part && f.n === 1 ? a.names ?? [] : [], at = who.map((n) => clean(n.name).split(" ").indexOf(f.meant)); i += f.n;
    if (run && at.length && at.every((x) => x > 0) && !who.some((n) => run!.who.includes(n.name))) {
      const own = who.filter((n) => run!.typed.length === 1 && run!.typed[0].length === 1 && clean(n.name).startsWith(run!.typed[0])); // "S Rao" is Sunil Rao
      if (!own.length) {
        const name = [...run.typed, typed].map((w) => w[0].toUpperCase() + w.slice(1)).join(" "), like = [...new Set([...run.who, ...who.map((n) => n.name)])].join(" or ");
        undo(); notes.push(`There is no P&L for ${name}. For ${like}, write the full name.`); continue;
      }
      undo();
    }
    run = null; if (at.length && at.every((x) => x === 0)) begin(who.map((n) => n.name)).typed.push(typed);
    if (a.pass) { if (except && ["for", "in", "show", "with", "from"].includes(f.meant)) except = false; continue; }
    if (a.link) { link = a.link === "start" ? "start" : months.length > 0; continue; }
    hits++;
    const list = a.month !== undefined ? [a.month] : a.quarter !== undefined ? (a.quarter < 0 ? quarterOf(books.latest ?? 0, 0) : quarterOf(books.running ?? books.latest ?? 0, a.quarter)) : /^\d/.test(a.period ?? "") ? a.period!.split(",").map(Number) : null;
    if (!list) link = false;
    afterMonth = a.month !== undefined; afterBy = !!a.by;
    if (a.note) { notes.push(a.note); continue; }
    if (a.names) {
      if (a.names.length > 1) { notes.push(`${f.meant[0].toUpperCase()}${f.meant.slice(1)} could be ${(a.choices ?? a.names.map((n) => n.name)).filter((n, k, all) => all.indexOf(n) === k).join(" or ")}. Write the full name.`); continue; }
      if (a.branch && !except) notes.push(`${a.branch} belongs to ${a.names[0].name}. The books are not kept by branch, so this is the P&L of the whole vertical.`);
      (except ? left : picks).push(a.names[0]); continue;
    }
    if (a.except) { except = true; continue; }
    except = false;
    if (list) addMonths(list);
    if (a.by) { if (!by || by === "total") by = a.by; else if (a.by !== "total" && a.by !== by) also = a.by; }
    if (a.period && !list) period = a.period;
    if (a.view) view = a.view;
    if (a.line) line = true;
    if (a.open) open = true;
    if (a.show) shows.add(a.show === "plan" ? "next" : a.show);
    if (a.reset) reset = true;
  }
  if (months.length === 1 && period === "ytd") months.unshift(...Array.from({ length: months[0] }, (_, i) => i)); // "YTD November"
  if (months.length) period = new Set(months).size === 12 ? "fy" : [...new Set(months)].sort((a, b) => a - b).join();

  // A name with its team in brackets is one thing with two names: the first one stands for both. A group with some of
  // its own verticals after it is that group, shown with its verticals.
  const same = (a: Named, b: Named) => a.units.join() === b.units.join(), inside = (a: Named, b: Named) => a.units.length > 0 && a.units.length < b.units.length && a.units.every((u) => b.units.includes(u));
  const sets = picks.filter((n, i) => !n.units.length || picks.findIndex((x) => same(x, n)) === i), opened = new Set<string>();
  const kept = sets.filter((n, i) => { const of = sets.slice(0, i).reverse().find((x) => x.key.includes("/") && inside(n, x)); if (of) opened.add(of.key); return !of; });
  const spec: Spec = { ...(reset ? startOf(s) : now) }, keys = [...new Set(kept.map((n) => n.key))];
  if ((by === "vertical" || also === "vertical") && (keys.length || (by && also))) { open = true; by = by === "vertical" ? also : by; }
  if (keys.length || by) {
    const home = [...new Set(keys.map((k) => (k.includes("/") ? k.slice(0, k.indexOf("/")) : "vertical")))], g = s.groupings.find((x) => x.id === home[0]);
    const whole = home.length === 1 && !!g && g.groups.every((x) => keys.includes(`${g.id}/${x.id}`)); // each of its groups: the grouping itself
    Object.assign(spec, { by: keys.length ? (home.length === 1 && g ? g.id : "vertical") : by, pick: whole ? [] : keys, except: [], open: keys.filter((k) => opened.has(k)), moves: {} });
    if (keys.length === 1 && by && by !== "total" && by !== spec.by && !open) open = true; // "Reinsurance by director"
    if (spec.by === "company" && !s.groupings.some((x) => x.id === "company")) spec.by = "total"; // every vertical is of one company
    if (s.only && spec.by === "total") notes.push("Your login shows your own verticals, so this is their total.");
    if (!s.groupings.some((x) => x.id === spec.by) && !["vertical", "total"].includes(spec.by)) { notes.push(s.only ? "Your verticals are not divided in this way." : spec.by === "md" ? "No Managing Director is entered yet. Add them on Reporting Structure." : "There is no such grouping yet. Add it on Reporting Structure."); spec.by = now.by; spec.pick = now.pick; }
    for (const n of picks) if (!n.units.length) notes.push(`${n.name} has no vertical yet. Assign them on Reporting Structure.`);
  }
  if (left.length) spec.except = [...new Set([...spec.except, ...left.flatMap((n) => s.verticals.filter((v) => n.units.includes(v.id)).map((v) => v.code))])];
  if (open) spec.open = ["*"];
  if (view || line) spec.view = view || "summary";

  const has = (k: string) => shows.has(k);
  if (has("py") && !books.prior) notes.push("Last year's books are not loaded, so there is nothing to compare with.");
  if (has("paper")) spec.show = "paper";
  else if (has("next")) spec.show = "plan";
  else if (has("py") && books.prior) spec.show = "actual-py";
  else if (has("both") || has("le") || (has("actual") && has("aop"))) spec.show = "actual-aop";
  else if (has("actual")) spec.show = "actual";
  else if (has("aop")) spec.show = "aop";
  if (period) spec.period = period;
  else if (has("paper") || has("next") || has("le") || has("year")) spec.period = "fy";
  return { spec: tidy(spec), unknown: [...new Set(unknown)], notes: [...new Set(notes)], understood: hits > 0 };
}

/** The address of the P&L that words typed elsewhere ask for: all of them are understood, and they name whose P&L it is
 *  or a P&L itself. Null for anything else. */
export function plAskedFor(text: string, s: Structure | undefined): string | null {
  if (!s || text.trim().length < 3) return null;
  const a = ask(text, s, { fy: "", nextFy: "", prior: true }, { ...START, by: "" });
  return a.understood && !a.unknown.length && (a.spec.by || /\bp\s*(&|and|n)?\s*l\b|profit and loss/i.test(text)) ? `/pl-builder?ask=${encodeURIComponent(text.trim())}` : null;
}

/** The choices as an address, and back. Verticals go by their code. */
export function toQuery(s: Spec): string {
  const q = new URLSearchParams({ by: s.by, period: s.period, show: s.show, view: s.view });
  for (const k of ["pick", "except", "open"] as const) if (s[k].length) q.set(k, s[k].join("~"));
  if (Object.keys(s.moves).length) q.set("moves", Object.entries(s.moves).map(([v, g]) => `${v}:${g}`).join("~"));
  return q.toString();
}
export function fromQuery(q: URLSearchParams, s: Structure): Spec {
  const pickOf = <T extends string>(k: string, ok: readonly T[], or: T): T => (ok.includes(q.get(k) as T) ? (q.get(k) as T) : or), many = (k: string) => (q.get(k) ?? "").split("~").filter(Boolean);
  const names = new Set(namesOf(s).map((n) => n.key)), codes = new Set(s.verticals.map((v) => v.code)), by = pickOf("by", [...s.groupings.map((g) => g.id), "vertical", "total"], startOf(s).by), groups = new Set(s.groupings.find((g) => g.id === by)?.groups.map((g) => g.id)), period = q.get("period") ?? "";
  return tidy({
    by, pick: many("pick").filter((k) => names.has(k)), except: many("except").filter((c) => codes.has(c)), open: many("open"),
    period: /^(ftm|ytd|fy)$/.test(period) || (/^\d{1,2}(,\d{1,2}){0,11}$/.test(period) && period.split(",").every((m) => Number(m) < 12)) ? period : START.period,
    show: pickOf("show", ["actual-aop", "actual", "aop", "actual-py", "plan", "paper"], START.show), view: pickOf("view", ["side", "summary", "months"], START.view),
    moves: Object.fromEntries(many("moves").map((m) => m.split(":") as [string, string]).filter(([v, g]) => codes.has(v) && (g === "" || groups.has(g)))),
  });
}
