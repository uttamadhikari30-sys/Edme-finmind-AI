/** What the assistant answers by itself, without the AI service: worked out by rule from the figures of the dashboard and
 *  of P&L Builder, so the same question always has the same answer. What a question is about is told by its words; whose
 *  figures, which months and which comparison it means is read by lib/pl/ask.ts. What is not understood is said. Pure. */
import { amountIn, numberIn, unitName, type Currency, type Unit } from "@/lib/amounts";
import { causes } from "@/lib/dashboard-decisions";
import { addUp, byMonth, ebitda, expected, mixOf, outlook, planEbitda, share, spanLabel, type Book, type Totals, type UnitYear, type Year } from "@/lib/dashboard-year";
import type { Structure } from "@/lib/groups";
import { ideasFor, reachOf } from "@/lib/ideas";
import { NO_CLIENT, type Renewal } from "@/lib/path-to-aop";
import { ask, clean, namesOf, START, toQuery, type Spec } from "@/lib/pl/ask";
import { blocksOf, columnsOf, LINES, forLine, monthly, monthsOf, plEngine, whenOf, type Block } from "@/lib/pl/group-pl";
import { ALL_MONTHS, planSource, type CostOverride } from "@/lib/pl/head-data";
import { hasPrior, headCell, type HeadCol } from "@/lib/pl/head-render";
import { HEAD_ROWS } from "@/lib/pl/head-structure";
import type { PaperImpact } from "@/lib/pl/paper";
import { unitLabel } from "@/lib/scope";

export type Facts = {
  /** The company, a vertical or a Managing Director's verticals. */ whose: string; /** This login sees the company. */ full: boolean;
  structure: Structure; cost?: CostOverride; aop?: CostOverride; impact: PaperImpact;
  year: Year; /** Policies by their expiry, from April to the end of the quarter after the year. */ renewals: Renewal[]; book: Book; today: string; currency: Currency; unit: Unit;
  /** What this login can open. */ pages: { href: string; label: string; section: string; kw?: string }[];
};
export type Reply = { text: string; /** The page with the detail. */ see?: { href: string; label: string } };
/** An answer with only the address of that page. */
type Draft = { text: string; see?: string };

type Topic = "help" | "actions" | "renewals" | "paper" | "plan" | "products" | "states" | "clients" | "lines" | "cost" | "outlook" | "behind" | "ranking" | "result" | "pl";
/** The first one whose words are in the question is what it is about. */
const TOPICS: [Topic, RegExp][] = [
  ["help", /^\W*(hi|hello|hey|help|namaste|thanks?|thank you)\W*(maya)?\W*$|\bwhat can (you|i) (do|ask|answer)\b/],
  ["actions", /\b(actions?|steps?|improv\w*|lift|raise|recommend\w*|suggest\w*|advi[cs]e|ideas?|recover\w*)\b|\b(what|how) (should|can|could|do|to)\b.*\b(do|grow|increase|reduce|cut|save|earn more)\b/],
  ["renewals", /\b(renewals?|renew|renews|renewed|expir\w*|lapsed?|retention)\b|\bclients?\b.*\b(lost|lose|losing|left)\b|\b(lost|lose|losing)\b.*\bclients?\b/],
  ["paper", /\bconsultation|\bpaper\b/],
  ["plan", /\b(new|next|coming|upcoming)( year'?s?)? (aop|plan|budget|year)\b|\b(20)?27 ?[-–\/] ?(20)?28\b|\bfy ?'?(20)?28\b/],
  ["products", /\bproducts?\b|\blines? of business\b|\blob\b|\bpolicy types?\b/],
  ["states", /\bstates?\b|\bregions?\b|\bgeograph\w*/],
  ["clients", /\b(clients?|customers?)\b/],
  ["lines", /\b(front|mid|back) ?office\b|\b(support|common|direct) costs?\b|\bcontribution\b|\bcm ?[12]\b|\bdistribution fees?\b|\bnet revenue\b/],
  ["cost", /\b(costs?|expens\w*|overruns?|over ?sp[ae]n\w*|spend\w*|spent)\b/],
  ["outlook", /\b(outlook|year[- ]end|forecast\w*|estimat\w*|project(ed|ion|ions)|by march|(close|end|finish) the year|landing|on (track|target|course))\b|\b(left|remaining|pending|needed|required) to\b|\b(aop|target)\b.*\b(left|remaining|pending|to go)\b/],
  ["behind", /\b(behind|below|short|shortfalls?|lag\w*|miss(ed|ing)?|under ?perform\w*|not (achiev|reach|meet)\w*|gaps?)\b/],
  ["ranking", /\b(top|best|highest|largest|biggest|most|rank\w*|leading|strongest|lowest|least|smallest|weakest|worst|bottom)\b/],
  ["result", /\b(summar\w*|board|commentary|overview|highlights?|perform\w*|status|results?|stand(?:s|ing)?|why|explain\w*|moved|changed|fall|fell|drop|dropped|declin\w*|rise|rose|grew|doing|position)\b|\bhow (are|did|is|was|have|has)\b/],
  ["pl", /\bp ?(&|and|n) ?l\b|\bpnl\b|\bprofit and loss\b|\bstatement\b/],
];
/** Single lines of the P&L that can be asked for. */
const LINE: [RegExp, string, string][] = [
  [/\bfront ?office\b|\bdirect costs?\b/, "FO_TOTAL", "Front Office cost"], [/\bmid ?office\b/, "MO_TOTAL", "Mid Office cost"], [/\b(support|common) costs?\b|\bback ?office\b/, "CC_TOTAL", "Support cost"],
  [/\bcm ?1\b|\bcontribution margin 1\b/, "CM1", "Contribution Margin 1"], [/\bcm ?2\b|\bcontribution\b/, "CM2", "Contribution Margin 2"], [/\bdistribution fees?\b/, "FEES", "distribution fees"], [/\bnet revenue\b/, "NET_FEES", "net revenue"],
];
/** Words of a question that say nothing about whose figures it means. Those of lib/pl/ask.ts are not among them. */
const COMMON = new Set(("actions action steps step improve improving improvement improvements lift raise recommend recommendation recommendations suggest suggestion suggestions advice advise idea ideas recover recovery should could would can grow increase reduce cut save earn earned earning renewals renewal renew renews renewed expiry expiring expire expires expired lapsed lapse retention clients client customers customer lost lose losing left upcoming products product policy policies type types lob states state regions region geography geographical cost costs expense expenses expenditure overrun overruns overspent overspend overspending spend spending spent forecasting project projected projections close end finish landing behind below short shortfall shortfalls lag lagging lags miss missed missing under underperforming underperform achieving achieve reached reach reaching meet meeting remaining pending needed required fall fell falling drop dropped decline declined rise rose rising grew went go going up down since track due met gap gaps top best highest largest biggest most rank ranking ranks ranked leading strongest lowest least smallest weakest worst bottom high low higher lower summarise summarize summarized board commentary overview highlight highlights performing perform performed status stand stands standing result results why explain explained explanation moved changed change changes doing position brief where when who whom whose was were been being has have had having did done than more less much many few there here their them he she if or but so because due reason reasons cause causes driver drivers analyse analysis analyze currently today recent recently going go any some no yes over above up down out into during since very really good bad better big small made money rupees amount amounts value quick quickly draft write prepared note notes point points key major whether hi hello hey help namaste thank thanks maya question answer ask work works working look looks looking come comes came bring brings brought sell sells sold hold holds account part percent percentage ratio level levels way ways things thing three two one four five six seven eight nine ten first again still yet too front mid back support common direct distribution fee fees net income"
  // Hindi in Latin letters, and the small words of Hindi as it is written.
  + " kitna kitni kitne kya hai hain ho hua hui hue raha rahi rahe ka ki ke ko se me mein aur ya par tak liye kaun kaunsa kaunse kaunsi kaise kaisa kaisi kahan batao bataye bataiye dikhao dikhaye mera meri mere hamara hamari hamare mujhe apna apne apni sab sabhi kar kare karo karein karna chahiye wala wali wale sa si"
  + " का की के को से में पर तक ने है हैं हो हुआ हुई हुए था थी थे रहा रही रहे और या क्या कौन सा सी कौनसा कौनसे कौनसी कितना कितनी कितने कैसे कैसा कैसी कहां कहाँ कब किस किसका किसकी दिखाओ दिखाएं दिखाइए बताओ बताएं बताइए मुझे मेरा मेरी मेरे हमारा हमारी हमारे अपना अपनी अपने सभी सब कर करें करो करे करना लिए चाहिए यह ये वह वे वाला वाली वाले भी ही तो").split(" ").map(plain));
/** Everyday Hindi, in both scripts, and what it stands for here. */
const HINDI = new Map(("where:kahan kaha kahaan kidhar कहां कहाँ किधर|how:kaise कैसे|upload:अपलोड|approve:manjoor manzoor मंजूर|submit:jama जमा|enter:bhare bharna bharen bharu bharun भरें भरना भरूं|change:badle badalna badlu बदलें बदलना बदलूं|policy:पॉलिसी|list:सूची लिस्ट|plan:योजना प्लान|payroll:पेरोल|theme:थीम|department:विभाग|freeze:फ्रीज|behind:peeche piche पीछे|cost:kharcha kharch kharche खर्च खर्चा खर्चे लागत|profit:munafa मुनाफा लाभ|revenue:kamai कमाई आमदनी राजस्व रेवेन्यू|why:kyu kyun kyon क्यों क्यूं|summary:haal saransh हाल सारांश|improve:sudhar badhaye badhana badhane badhao सुधार सुधारें बढाने बढाएं बढाना बढाओ|renewals:नवीनीकरण रिन्यूअल|clients:grahak ग्राहक ग्राहकों क्लाइंट|states:rajya राज्य राज्यों|months:mahina mahine महीना महीने महीनों माह|year:saal साल वर्ष|quarter:timahi तिमाही|most:sabse सबसे|more:zyada jyada ज्यादा अधिक|below:kam कम|this:इस|last:pichle pichhle पिछले|next:agle अगले|new:naya naye nayi नया नए नई|ebitda:एबिटडा|aop:एओपी|vertical:वर्टिकल").split("|").flatMap((x) => { const [to, words] = x.split(":"); return words.split(" ").map((w): [string, string] => [plain(w), to]); }));
/** Without the dot below a letter, which is written or left out as one likes. */
function plain(w: string): string { return w.normalize("NFD").replace(/\u093c/g, "").toLowerCase(); }
/** The question with its Hindi words in English. */
const english = (text: string) => text.normalize("NFD").replace(/[\p{L}\p{M}]+/gu, (w) => HINDI.get(plain(w)) ?? w)
  .replace(/\b(?:is|this) (month|year|quarter)s?\b/gi, "this $1").replace(/\b(last|next) (month|year|quarter)s?\b/gi, "$1 $2").replace(/\bmost more\b/gi, "highest").replace(/\bmost below\b/gi, "lowest");
/** Other words for a cost head, by a word of its name. */
const HEAD: Record<string, string> = Object.fromEntries("payroll manpower salary ctc vetan tankhwah".split(" ").map((w) => [w, "salaries"]));
const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
type Measure = "rev" | "exp" | "ebitda" | "margin";

type Asked = { /** In English and small letters. */ text: string; topic: Topic | null; spec: Spec; /** Words that nobody knows here. */ left: string[]; notes: string[]; /** Names someone, a period or a figure. */ known: boolean; measure: Measure | null; /** A single line of the P&L: its code and name. */ line: [string, string] | null; n: number | null; low: boolean; months: boolean };
function read(asked: string, f: Facts, done: number): Asked {
  const text = english(asked).replace(/[’']s\b/g, ""), t = text.toLowerCase(), own = new Set([...namesOf(f.structure).map((n) => n.name), ...f.structure.verticals.flatMap((v) => [v.code, ...v.branches])].flatMap((n) => clean(n).split(" "))), foreign: string[] = [];
  const bare = text.replace(/[\p{L}\p{M}]+/gu, (w) => { const p = plain(w); if (COMMON.has(p) && !own.has(p)) return " "; if (/[^\u0000-\u024f]/.test(w)) { foreign.push(w.normalize("NFC")); return " "; } return w; });
  const a = ask(bare, f.structure, { fy: f.year.fy, nextFy: f.cost?.books?.nextFy ?? "", prior: hasPrior(f.cost), latest: Math.max(0, done - 1), running: Math.min(11, done) }, { ...START, by: "", period: "" });
  const typed = t.match(/\b([1-9]|10)\b(?! ?(cr|crore|lakh|%|month|day|-))/)?.[1] ?? NUMBERS.findIndex((w, i) => i > 0 && new RegExp(`\\b${w}\\b`).test(t));
  // "Growth" alone asks for no other year.
  const notes = a.notes.flatMap((n) => (!n.startsWith("Last year's books") ? [n] : /\b(last|previous|prior) year\b|\byoy\b|\byear on year\b/.test(t) ? ["Last year's books are not loaded, so the comparison is with the AOP."] : []));
  return {
    text: t, topic: TOPICS.find(([, words]) => words.test(t))?.[0] ?? (a.spec.show === "plan" ? "plan" : null), spec: a.spec, left: [...a.unknown.filter((w) => !/^(\d.*|years?|months?|quarters?)$/.test(w)), ...foreign].map((w) => HEAD[w] ?? w), notes, known: a.understood, n: Number(typed) > 0 ? Number(typed) : null,
    measure: /\bmargins?\b/.test(t) ? "margin" : /\b(ebitda|profits?|profitable|earnings)\b/.test(t) ? "ebitda" : /\b(costs?|expens\w*)\b/.test(t) ? "exp" : /\b(revenue|brokerage|income|sales)\b/.test(t) ? "rev" : null,
    line: LINE.flatMap(([words, code, name]): [string, string][] => (words.test(t) ? [[code, name]] : []))[0] ?? null,
    low: /\b(lowest|least|smallest|weakest|worst|bottom)\b/.test(t), months: /\bmonths?\b/.test(t) && !/\b(this|last|latest|current|the) months?\b/.test(t),
  };
}
/** Words of a question for a page that do not tell which one. */
const LITTLE = new Set("where find open check view page screen menu show shows see the and for how can what which this that our your you are with from into does have has was not get need want please could should would they their there tell about any all new mine apna apne apni mera mere meri hamara hamare hamari mujhe karu karun karoon karna kare karen karein karo karte kar hai hain liye".split(" "));
const VIEW = "find|see|view|open|check", TAKE = "export|download|print", DO = "approve|submit|freeze|upload|import|close|reopen|enter|add|fill|create|change|edit|set|update|delete|remove|assign|reset";
/** A question for the place where something is seen, taken along or done. In Hindi the doing word follows at once: "kahan upload karu". */
const WHERE = new RegExp(`\\b(?:where|how)(?: (?:do|can|should|must|would|to))?(?: (?:i|we|se))? (?:(${VIEW})|(${TAKE})|(${DO}))\\b|\\b(which) (?:page|screen|menu)\\b`);
/** One form of a word: approvals, approved and approve are the same here. */
const one = (w: string) => w.replace(/^(approv|submi|freez|reopen|upload|download|export)\w*$/, "$1").replace(/^frozen$/, "freez").replace(/^import(s|ed|ing)?$/, "upload").replace(/ies$/, "y").replace(/([^s])s$/, "$1");
const parts = (t = "") => clean(t).replace(/\bnon payroll\b/g, "nonpayroll").replace(/\bp l\b/g, "pnl").split(" ").filter((w) => w && !LITTLE.has(w)).map(one);
/** Doing words that stand for the same: to add is to enter, to edit is to change. The others have to be named as they are. */
const DOING = new Map(DO.split("|").map((w): [string, string] => [one(w), /^(enter|add|fill|create)$/.test(w) ? "enter" : /^(change|edit|set|update|delete|remove|assign|reset)$/.test(w) ? "change" : one(w)])), TAKING = new Set(TAKE.split("|").map(one));
type Page = Facts["pages"][number];
/** The pages of the menu that the words of a question name, the best first. Of something to be done, only pages whose words say that it is done there. */
function pagesFor(text: string, f: Facts, todo?: string): { p: Page; n: number }[] {
  const words = [...new Set(parts(text))].filter((w) => w.length > 2), named = words.filter((w) => !DOING.has(w) && !TAKING.has(w)), pairs = words.slice(1).map((w, i) => ` ${words[i]} ${w} `), act = todo && DOING.get(one(todo));
  return f.pages.map((p) => {
    // Nearly every page of planning has "AOP" in its name.
    const label = parts(p.label), kw = parts(p.kw), has = (w: string) => (label.includes(w) ? (w === "aop" ? 1 : 3) : kw.includes(w) ? 1 : 0), lines = [label, kw].map((l) => ` ${l.join(" ")} `), known = named.filter(has).length;
    const n = words.reduce((t, w) => t + has(w), 0) + pairs.filter((x) => lines.some((l) => l.includes(x))).length, does = new Set([...label, ...kw].flatMap((w) => DOING.get(w) ?? []));
    return { p, n, extra: label.length, all: known === named.length, fits: !named.length ? false : act ? known * 2 > named.length && (does.has(act) || (act === "enter" && does.has("upload"))) : n >= 3 || (todo !== undefined && known === named.length) };
  }).filter((x) => x.fits).sort((a, b) => Number(b.all) - Number(a.all) || b.n - a.n || a.extra - b.extra);
}
const pageFor = (text: string, f: Facts): Page | undefined => pagesFor(text, f)[0]?.p;
/** "Where is the Renewal Radar?": the whole name of a page. */
const byName = (text: string, f: Facts) => { const asked = /^\W*where(?: is| are)? (.+)$/.exec(text), words = asked ? parts(asked[1]) : []; return words.length ? f.pages.find((p) => { const label = parts(p.label); return label.length === words.length && label.every((w) => words.includes(w)); }) : undefined; };
const noPage = (f: Facts) => `There is no page for this in your menu.${f.full ? "" : " Finance or the Admin can help."}`;
/** What is not on a page of the menu but at the top of every one. */
const BAR: [RegExp, string][] = [
  [/\b(themes?|dark|colou?rs?)\b/, "**Theme** is at the top of every page, on the right: six themes, each light or dark."],
  [/\b(crores?|lakhs?|currency|dollars?|usd)\b/, "Currency and unit are at the top of every page, on the right, beside **Theme**."],
];
/** A question for a place that is one for figures after all: "where do we see the highest cost". */
const RANKED = /\b(highest|largest|biggest|most|top|best|lowest|least|smallest|worst|behind|below|above|shortfalls?|lose|loses|losing|loss|losses|overruns?)\b/;

const pct = (v: number) => `${v <= -0.05 ? "−" : ""}${Math.abs(v).toFixed(1)}%`, count = (n: number, one: string, many: string) => `${n.toLocaleString("en-IN")} ${n === 1 ? one : many}`;
const lineup = (l: string[]) => (l.length < 2 ? l.join("") : `${l.slice(0, -1).join(", ")} and ${l[l.length - 1]}`), cap = (s: string) => s && s[0].toUpperCase() + s.slice(1);
const put = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join("\n\n"), bullets = (l: (string | false | null | undefined)[]) => l.filter(Boolean).map((x) => `- ${x}`).join("\n");
const table = (head: string[], rows: string[][]) => [head, head.map(() => "---"), ...rows].map((r) => `| ${r.map((c) => c.replace(/\|/g, "/")).join(" | ")} |`).join("\n");
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** One question with everything its answer is made of. */
function about(r: Asked, f: Facts, done: number) {
  const v = f.structure.verticals, label = new Map(v.map((x) => [x.id, unitLabel(x)])), named = new Map(namesOf(f.structure).map((n) => [n.key, n])), out = new Set(v.filter((x) => r.spec.except.includes(x.code)).map((x) => x.id));
  const sets = r.spec.pick.flatMap((k) => named.get(k) ?? []), all = !sets.length && !out.size, ids = new Set((sets.length ? sets.flatMap((s) => s.units) : v.map((x) => x.id)).filter((id) => !out.has(id)));
  const april = Number(f.year.fy.slice(3, 7)), month = (d: string) => (Number(d.slice(0, 4)) - april) * 12 + Number(d.slice(5, 7)) - 4, mine = f.renewals.filter((x) => ids.has(x.unit));
  const units = f.year.units.filter((u) => (u.id === null ? all && f.full : ids.has(u.id))), months = f.year.months, at = (p: string) => (!p ? [] : p === "ftm" ? (done ? [done - 1] : []) : p === "ytd" ? months.flatMap((_, i) => (i < done ? [i] : [])) : p === "fy" ? ALL_MONTHS : monthsOf(p, f.cost));
  const named12 = [...months, ...["Apr", "May", "Jun"].map((m) => ({ label: `${m} ${april + 1}`, state: "ahead" as const }))], called = (l: number[]) => (l.every((m, i) => !i || m === l[i - 1] + 1) ? spanLabel(named12, [l[0], l[l.length - 1]]) : lineup(l.map((m) => named12[m].label)));
  const C = (x: number) => amountIn(x, f.currency, f.unit).replace(/^-/, "−"), some = (s: string) => /[1-9]/.test(s), N = (x: number) => { const s = numberIn(Math.abs(x), f.currency, f.unit); return x < 0 && some(s) ? `−${s}` : s; };
  return {
    r, f, done, units, ids, all, months, C, N, some, called, at, month, mine, /** Policies that expire in this financial year. */ policies: mine.filter((x) => month(x.expiry) < 12),
    who: all ? f.whose : `${sets.length ? lineup(sets.map((s) => (s.kind === "Vertical" || (s.units.length === 1 && v.find((x) => x.id === s.units[0])?.name === s.name) ? label.get(s.units[0]) ?? s.name : s.name))) : f.whose}${out.size ? ` without ${lineup([...out].map((id) => label.get(id)!))}` : ""}`,
    name: (id: string | null) => (id && label.get(id)) || "Without a vertical",
    costs: f.year.costs.filter((c) => (c.unit === null ? all && f.full : ids.has(c.unit))), u: unitName(f.currency, f.unit),
    /** The chosen months added up. */ over: (list: UnitYear[], l: number[]): Totals => { const m = byMonth(list, months.length); return addUp(l.map((i) => m[i])); },
    /** "+0.14", or plain where it rounds to zero. */ signed: (x: number) => { const s = N(Math.abs(x)); return `${some(s) ? (x > 0 ? "+" : "−") : ""}${s}`; },
    /** "₹1.35 Cr below its AOP (98.5%)" */ against: (now: number, plan: number, its = "its AOP") => { const s = C(Math.abs(now - plan)); return !some(s) ? `on ${its}` : `${s} ${now > plan ? "above" : "below"} ${its}${plan > 0 ? ` (${pct(share(now, plan))})` : ""}`; },
    /** The figures are, or hold, what was set up before launch. */ sample: (l: number[], say = "These months still hold sample entries.") => l.some((i) => f.year.sample.rev[i] || f.year.sample.exp[i]) && say,
  };
}
type C = ReturnType<typeof about>;
const RESTS = "The Latest Estimate rests on months that still hold sample entries.";

/** The months asked for, those that count, and what is to be said of the rest. */
function period(c: C, usual: string) {
  const at = c.at(c.r.spec.period || usual), ended = at.filter((i) => i < c.done), open = at.filter((i) => i >= c.done);
  return { at, ended, when: ended.length ? c.called(ended) : at.length ? c.called(at) : "", open: ended.length && open.length ? `${c.called(open)} ${open.length > 1 ? "have" : "has"} not ended and ${open.length > 1 ? "are" : "is"} not counted.` : "" };
}
/** For months without books: their AOP. */
function ahead(c: C, at: number[], when: string): Draft {
  if (!at.length) return { text: "No month of this financial year has ended yet, so there are no actual figures." };
  const t = c.over(c.units, at), state = c.months[at[0]].state;
  return { text: put(`**${when}** ${state === "ahead" ? "has not commenced" : state === "running" ? "is under way, and its books are posted after it ends" : "has ended, and its books are not posted yet"}.`, t.planRev > 0 ? `Its AOP for ${c.who} is revenue of ${c.C(t.planRev)}, cost of ${c.C(t.planExp)} and EBITDA of ${c.C(planEbitda(t))}, a margin of ${pct(share(planEbitda(t), t.planRev))}.` : `There is no AOP for ${c.who} in these months.`), see: "/le-forecast" };
}
const four = (c: C, t: Totals) => table([c.u, "Actual", "AOP", "Variance"], [
  ["Revenue", c.N(t.rev), c.N(t.planRev), c.signed(t.rev - t.planRev)], ["Cost", c.N(t.exp), c.N(t.planExp), c.signed(t.exp - t.planExp)], ["EBITDA", c.N(ebitda(t)), c.N(planEbitda(t)), c.signed(ebitda(t) - planEbitda(t))],
  ["EBITDA margin", pct(share(ebitda(t), t.rev)), pct(share(planEbitda(t), t.planRev)), points(share(ebitda(t), t.rev) - share(planEbitda(t), t.planRev))],
]);
const some1 = (v: number) => /[1-9]/.test(Math.abs(v).toFixed(1)), points = (v: number) => `${some1(v) ? (v > 0 ? "+" : "−") : ""}${Math.abs(v).toFixed(1)} points`;
/** Cost by head: what was spent and its AOP. */
function heads(c: C, at: number[]) {
  const by = new Map<string, { name: string; now: number; plan: number }>(), sum = (v: number[]) => at.reduce((t, i) => t + v[i], 0);
  for (const x of c.costs) { const h = by.get(x.name) ?? { name: x.name, now: 0, plan: 0 }; h.now += sum(x.v); h.plan += sum(x.plan); by.set(x.name, h); }
  return [...by.values()].map((h) => ({ ...h, more: h.now - h.plan })).sort((a, b) => b.more - a.more);
}
const above = (c: C) => (h: { more: number; plan: number }) => h.plan > 0 && h.more >= h.plan / 1000 && c.some(c.N(h.more));
/** Renewals of these months that did not come through, in words. */
function missed(c: C, ids: Set<string>, at: number[]) {
  const l = causes(c.f.renewals, ids, at, c.f.year.fy, c.f.today, "client").sort((a, b) => b.lost + b.late - a.lost - a.late), lost = l.reduce((t, x) => t + x.lost, 0), late = l.reduce((t, x) => t + x.late, 0), led = l.filter((x) => x.name !== NO_CLIENT).slice(0, 2).map((x) => x.name);
  return lost + late >= 1 ? `renewals of ${[lost >= 1 ? `${c.C(lost)} were lost` : "", late >= 1 ? `${c.C(late)} have expired with no result recorded` : ""].filter(Boolean).join(" and of ")}${led.length ? `, the largest from ${lineup(led)}` : ""}` : "";
}

function result(c: C): Draft {
  const p = period(c, c.done ? "ftm" : "fy"), at = p.ended; if (!at.length) return ahead(c, p.at, p.when);
  const t = c.over(c.units, at), e = ebitda(t), has = t.planRev > 0, one = at.length === 1 && at[0] > 0, was = one ? c.over(c.units, [at[0] - 1]) : null, by = c.units.filter((u) => u.id && u.planRev.some(Boolean)).map((u) => ({ name: c.name(u.id), gap: ((x) => x.rev - x.planRev)(c.over([u], at)) })).sort((a, b) => a.gap - b.gap);
  const moved = (now: number, then: number) => { const d = then > 0 ? ((now - then) / then) * 100 : 0; return !some1(d) ? "did not change" : `${d > 0 ? "rose" : "fell"} ${Math.abs(d).toFixed(1)}%`; }, low = by[0], top = by[by.length - 1], over = heads(c, at).filter(above(c)), lost = missed(c, c.ids, at);
  const whole = c.at("ytd"), y = c.over(c.units, whole), end = outlook(c.units, c.done);
  const why = bullets([
    was && was.rev > 0 && `Against ${c.months[at[0] - 1].label}, revenue ${moved(t.rev, was.rev)} and cost ${moved(t.exp, was.exp)}.`,
    has && by.length > 1 && low.gap <= -1 && `The largest shortfall of revenue is in ${low.name}, ${c.C(-low.gap)} below its AOP${top.gap >= 1 ? `; ${top.name} is ${c.C(top.gap)} above` : ""}.`,
    has && (over.length ? `Above their AOP: ${lineup(over.slice(0, 3).map((h) => `${h.name} by ${c.C(h.more)}`))}.` : "Every cost head is within its AOP."),
    lost && `${cap(lost)}.`,
  ]);
  return {
    text: put(
      `**${cap(c.who)}, ${p.when}:** revenue of ${c.C(t.rev)} and EBITDA of ${c.C(e)}, a margin of ${pct(share(e, t.rev))}.${has ? ` Revenue is ${c.against(t.rev, t.planRev)}, EBITDA ${c.against(e, planEbitda(t))}.` : ""}`,
      four(c, t), why && "**What stands behind it**", why,
      whole.length > at.length && `**Year to date**, ${c.called(whole)}: revenue of ${c.C(y.rev)}${y.planRev > 0 ? `, ${pct(share(y.rev, y.planRev))} of its AOP` : ""}; EBITDA of ${c.C(ebitda(y))}, a margin of ${pct(share(ebitda(y), y.rev))}.`,
      end && `**Year end** by the Latest Estimate: revenue of ${c.C(end.rev)} against an AOP of ${c.C(end.planRev)}, EBITDA of ${c.C(ebitda(end))} against ${c.C(planEbitda(end))}.`,
      p.open, c.sample(at)),
    see: "/pl",
  };
}

function behind(c: C): Draft {
  const p = period(c, "ytd"), at = p.ended, see = "/market-to-target"; if (!at.length) return ahead(c, p.at, p.when);
  const profit = c.r.measure === "ebitda" || c.r.measure === "margin", word = profit ? "EBITDA" : "revenue", of = (t: Totals): [number, number] => (profit ? [ebitda(t), planEbitda(t)] : [t.rev, t.planRev]), short = (u: UnitYear, l: number[]) => { const [a, b] = of(c.over([u], l)); return b - a; };
  const list = c.units.filter((u) => u.id && c.over([u], at).planRev > 0).map((u) => { const [now, plan] = of(c.over([u], at)); return { u, name: c.name(u.id), now, plan, gap: plan - now }; }).sort((a, b) => b.gap - a.gap), late = list.filter((x) => x.gap >= Math.max(1, Math.abs(x.plan) / 1000));
  if (!list.length) return { text: `There is no AOP for ${c.who} in ${p.when} to compare with.` };
  const why = (x: (typeof list)[number]) => { const worst = at.map((i) => ({ i, gap: short(x.u, [i]) })).sort((a, b) => b.gap - a.gap)[0], lost = missed(c, new Set([x.u.id!]), at); return `**${x.name}**: ${lost || "no lost or unresolved renewal is recorded"}.${at.length > 1 && worst.gap >= 1 && worst.gap * at.length > x.gap * 1.2 ? ` Its weakest month is ${c.months[worst.i].label}, ${c.C(worst.gap)} short.` : ""}`; };
  const rest = "The AOP is not set by client, so renewals explain a part of a shortfall. The rest is new business or timing.";
  if (list.length === 1) {
    const x = list[0];
    return { text: put(`**${x.name}**, ${p.when}: ${word} of ${c.C(x.now)}, ${c.against(x.now, x.plan)}.`, at.length > 1 && table([c.u, "Actual", "AOP", "Variance"], at.map((i) => { const [a, b] = of(c.over([x.u], [i])); return [c.months[i].label, c.N(a), c.N(b), c.signed(a - b)]; })), late.length > 0 && put("**Why**", bullets([why(x)]), rest), p.open, c.sample(at)), see };
  }
  const near = list[0];
  if (!late.length) return { text: put(`No vertical is behind its AOP ${word} for ${p.when}. The closest to it is ${near.name}, ${c.against(near.now, near.plan)}.`, p.open, c.sample(at)), see };
  return {
    text: put(
      `**${late.length} of ${list.length} verticals ${late.length > 1 ? "are behind their" : "is behind its"} AOP ${word}** for ${p.when}, ${late.length > 1 ? "together " : ""}by ${c.C(late.reduce((t, x) => t + x.gap, 0))}.`,
      table([c.u, "Actual", "Shortfall", "% of AOP"], late.slice(0, 8).map((x) => [x.name, c.N(x.now), c.N(x.gap), x.plan > 0 ? pct(share(x.now, x.plan)) : "—"])), late.length > 8 && `${late.length - 8} more are behind by smaller amounts.`,
      "**Why**", bullets(late.slice(0, 3).map(why)), rest, p.open, c.sample(at)), see,
  };
}

function cost(c: C): Draft {
  const p = period(c, "ytd"), at = p.ended, see = c.f.full ? "/cost-control" : "/pl"; if (!at.length) return ahead(c, p.at, p.when);
  const t = c.over(c.units, at), all = heads(c, at), stem = (w: string) => w.slice(0, 5), mine = all.filter((h) => clean(h.name).split(" ").some((w) => w.length > 3 && c.r.left.some((x) => x.length > 3 && stem(x) === stem(w))));
  const sum = (v: number[]) => at.reduce((s, i) => s + v[i], 0), pairs = c.costs.filter((x) => x.unit && (!mine.length || mine.some((h) => h.name === x.name))).map((x) => ({ name: x.name, unit: c.name(x.unit), now: sum(x.v), plan: sum(x.plan), more: sum(x.v) - sum(x.plan) })).sort((a, b) => b.more - a.more);
  if (mine.length) {
    c.r.left = c.r.left.filter((x) => !mine.some((h) => clean(h.name).split(" ").some((w) => stem(w) === stem(x))));
    const now = mine.reduce((s, h) => s + h.now, 0), plan = mine.reduce((s, h) => s + h.plan, 0);
    return { text: put(`**${lineup(mine.map((h) => h.name))} of ${c.who}, ${p.when}:** ${c.C(now)}${plan > 0 ? `, ${c.against(now, plan)}` : ""}. That is ${pct(share(now, t.rev))} of revenue${t.planRev > 0 && plan > 0 ? `; the AOP has ${pct(share(plan, t.planRev))}` : ""}.`,
      pairs.length > 1 && table([c.u, "Actual", "AOP", "Variance"], pairs.slice(0, 10).map((x) => [mine.length > 1 ? `${x.name}, ${x.unit}` : x.unit, c.N(x.now), c.N(x.plan), c.signed(x.more)])), p.open, c.sample(at)), see };
  }
  const over = all.filter(above(c)), where = pairs.filter(above(c)).slice(0, 5), allowed = t.planRev > 0 ? (t.rev * t.planExp) / t.planRev : 0, high = allowed > 0 && c.some(c.N(t.exp - allowed)) ? t.exp - allowed : 0;
  return {
    text: put(
      `**Cost of ${c.who}, ${p.when}:** ${c.C(t.exp)}${t.planExp > 0 ? `, ${c.against(t.exp, t.planExp)}` : ""}. It takes ${pct(share(t.exp, t.rev))} of revenue${t.planRev > 0 ? `, where the AOP has ${pct(share(t.planExp, t.planRev))}` : ""}${high > 0 ? `: ${c.C(high)} more than the revenue earned allows` : high < 0 ? `: ${c.C(-high)} less than the revenue earned allows` : ""}.`,
      over.length ? put("**Above the AOP, by cost head**", table([c.u, "Actual", "AOP", "Above"], over.map((h) => [h.name, c.N(h.now), c.N(h.plan), c.signed(h.more)]))) : t.planExp > 0 && `No cost head is above its AOP. ${all.length ? `The closest is ${all[0].name}, ${c.against(all[0].now, all[0].plan)}.` : ""}`,
      new Set(pairs.map((x) => x.unit)).size > 1 && (where.length ? put("**Where cost is above its AOP**", bullets(where.map((x) => `${x.name} of ${x.unit}: ${c.C(x.more)} above (${pct(share(x.now, x.plan))} of its AOP)`))) : t.planExp > 0 && "No vertical is above the AOP of a cost head either."),
      p.open, c.sample(at)), see,
  };
}

/** The lines of a P&L with the columns of P&L Builder. Distribution fees only where there are some. */
function statement(c: C, cols: HeadCol[], only?: string[]): string {
  const fees = cols.some((x) => x.type === "value" && Math.abs(x.vals.FEES ?? 0) >= 1), names: Record<string, string> = { FEES: "Less distribution fees", FO_TOTAL: "Front Office cost", MO_TOTAL: "Mid Office cost", CC_TOTAL: "Support cost" };
  const codes = ["REV_TOTAL", "FEES", "NET_FEES", "FO_TOTAL", "CM1", "MO_TOTAL", "CM2", "CC_TOTAL", "EBITDA", "EBITDA_PCT"].filter((k) => (only ? only.includes(k) : fees || !/FEES/.test(k)));
  return table([c.u, ...cols.map((x) => x.label)], codes.map((code) => [names[code] ?? LINES.find((l) => l.code === code)?.name ?? code, ...cols.map((x) => cell(c, x, code))]));
}
function cell(c: C, col: HeadCol, code: string): string {
  const x = headCell(forLine(col, code), HEAD_ROWS.find((r) => r.code === code)!);
  return x.num === null ? "—" : x.kind === "pct" ? `${col.type !== "value" && x.num > 0 && some1(x.num) ? "+" : ""}${pct(x.num)}` : x.kind === "pp" ? points(x.num) : col.type === "value" ? c.N(x.num) : c.signed(x.num);
}
const blockOf = (c: C): Block => ({ id: "total", name: c.who, units: [...c.ids], level: 0, kind: c.all ? "total" : "group", whole: c.all && c.f.full });
const builder = (c: C, spec: Spec) => (c.f.structure.verticals.length > 1 ? `/pl-builder?${toQuery(spec)}` : spec.show === "plan" || spec.show === "paper" ? "/aop-builder" : "/pl");

function plan(c: C, paper: boolean): Draft {
  const { f } = c, e = plEngine(f.structure, f.cost, f.impact, f.aop), b = blockOf(c), spec: Spec = { ...c.r.spec, by: c.r.spec.by || (c.all ? "total" : "vertical"), show: paper ? "paper" : "plan", view: "side", period: paper ? "fy" : c.r.spec.period || "fy" }, months = monthsOf(spec.period, e.cost);
  const cols = columnsOf(e, b, spec, months), vals = cols.flatMap((x) => (x.type === "value" ? [x.vals] : [])), [now, was] = vals, see = builder(c, spec);
  if (!now || !now.REV_TOTAL) return { text: `There is no AOP of ${e.years.fy} for ${c.who} yet.`, see };
  const d = was.REV_TOTAL - now.REV_TOTAL;
  if (paper && !c.some(c.N(d)) && !c.some(c.N(was.EBITDA - now.EBITDA))) return { text: `**Consultation paper and the AOP of ${e.years.fy}, ${c.who}:** no effect so far. It is worked out on the AOP lines that the Business Heads enter, and none of those entered is affected.`, see };
  if (paper) return { text: put(`**Consultation paper and the AOP of ${e.years.fy}, ${c.who}:** revenue would ${c.some(c.N(d)) ? `${d < 0 ? "fall" : "rise"} by ${c.C(Math.abs(d))} to ${c.C(was.REV_TOTAL)}` : "not change"}, and EBITDA would be ${c.C(was.EBITDA)} instead of ${c.C(now.EBITDA)}.`, statement(c, cols.map((x) => ({ ...x, label: { main: "Normal", impact: "Impact", after: "After" }[x.key.split("|")[1]] ?? x.label })), ["REV_TOTAL", "EBITDA", "EBITDA_PCT"])), see };
  const growth = was.REV_TOTAL > 0 ? ((now.REV_TOTAL - was.REV_TOTAL) / was.REV_TOTAL) * 100 : null, each = b.units.length > 1 ? f.structure.verticals.filter((v) => c.ids.has(v.id)).flatMap((v) => { const one: Block = { ...b, units: [v.id], whole: false, kind: "vertical" }, a = e.head(one, "aop_plan", months, true).REV_TOTAL, x = e.head(one, "mis_le", months, true).REV_TOTAL; return a > 0 && x > 0 ? [{ name: unitLabel(v), g: ((a - x) / x) * 100 }] : []; }).sort((a, x) => x.g - a.g) : [];
  const spread = each.length > 2 && each[0].g - each[each.length - 1].g >= 0.1, sets = severalOf(c, e, spec, months);
  return {
    text: put(
      `**AOP of ${e.years.fy}, ${c.who}${spec.period === "fy" ? "" : `, ${whenOf(spec, e)}`}:** revenue of ${c.C(now.REV_TOTAL)}${growth === null ? "" : `, ${pct(Math.abs(growth))} ${growth < 0 ? "below" : "above"} the ${e.years.basis} Latest Estimate`}, and EBITDA of ${c.C(now.EBITDA)}, a margin of ${pct(now.EBITDA_PCT)}${was.REV_TOTAL ? ` against ${pct(was.EBITDA_PCT)}` : ""}.`,
      sets ?? statement(c, cols.map((x) => ({ ...x, label: { main: "New AOP", base: "Latest Estimate", var: "Growth" }[x.key.split("|")[1]] ?? x.label }))),
      spread && `Revenue grows most in ${lineup(each.slice(0, 2).map((x) => `${x.name} (${x.g > 0 ? "+" : ""}${pct(x.g)})`))}, and least in ${each[each.length - 1].name} (${each[each.length - 1].g > 0 ? "+" : ""}${pct(each[each.length - 1].g)}).`,
      `Basis of the AOP: ${planSource(e.plan).replace(": ", ", ")}.`, c.sample(c.at("ytd"), RESTS)), see,
  };
}

function yearEnd(c: C): Draft {
  const end = outlook(c.units, c.done), see = "/le-forecast";
  if (!end) return { text: c.done ? `There is no AOP for ${c.who} to estimate the year end from.` : "No month of this financial year has ended yet, so there is no estimate of the year end.", see };
  const now = c.over(c.units, c.at("ytd")), open = ALL_MONTHS.slice(c.done), need = end.planRev - now.rev, due = c.policies.filter((r) => r.status === "open" && r.expiry >= c.f.today), left = addUp(expected(c.units, c.done).slice(c.done));
  return {
    text: put(
      `**${c.f.year.fy}, ${c.who}:** by the Latest Estimate the year ends with revenue of ${c.C(end.rev)}, ${c.against(end.rev, end.planRev)}, and EBITDA of ${c.C(ebitda(end))}, ${c.against(ebitda(end), planEbitda(end))}.`,
      four(c, end).replace("| Actual |", "| Estimate |"),
      open.length > 0 && put("**What is still open**", bullets([
        `${c.called(open)} ${open.length > 1 ? "have" : "has"} to bring ${c.C(Math.max(0, need))} for the AOP, ${c.C(Math.max(0, need) / open.length)} a month. To date it was ${c.C(now.rev / c.done)} a month, and the estimate has ${c.C(left.rev / open.length)}.`,
        due.length > 0 && `${count(due.length, "renewal is", "renewals are")} still due, worth ${c.C(due.reduce((t, r) => t + r.amount, 0))}; at the chance recorded for each, ${c.C(due.reduce((t, r) => t + r.amount * r.chance, 0))}.`,
      ])), c.sample(c.at("ytd"), RESTS)), see,
  };
}

function ranking(c: C): Draft {
  const p = period(c, "ytd"), at = p.ended; if (!at.length) return ahead(c, p.at, p.when);
  const m = c.r.measure ?? "rev", word = { rev: "revenue", exp: "cost", ebitda: "EBITDA", margin: "EBITDA margin" }[m], of = (t: Totals) => (m === "rev" ? t.rev : m === "exp" ? t.exp : m === "ebitda" ? ebitda(t) : share(ebitda(t), t.rev)), shown = (t: Totals) => (m === "margin" ? pct(of(t)) : c.C(of(t)));
  const g = c.f.structure.groupings.find((x) => x.id === c.r.spec.by), rows = (c.r.months ? at.map((i) => ({ name: c.months[i].label, t: c.over(c.units, [i]) })) : g ? g.groups.map((x) => ({ name: x.name, t: c.over(c.units.filter((u) => u.id && x.units.includes(u.id)), at) })) : c.units.filter((u) => u.id).map((u) => ({ name: c.name(u.id), t: c.over([u], at) }))).filter((x) => x.t.rev > 0 || x.t.exp > 0).sort((a, b) => (c.r.low ? 1 : -1) * (of(a.t) - of(b.t)));
  if (rows.length < 2) return result(c);
  return {
    text: put(`**${cap(word)} of ${p.when}:** ${rows[0].name} ${c.r.low ? "is lowest" : "leads"} with ${shown(rows[0].t)}${rows[1] ? `, before ${rows[1].name} with ${shown(rows[1].t)}` : ""}.`,
      table([c.u, "Revenue", "EBITDA", "Margin"], rows.slice(0, c.r.n ?? 5).map((x) => [x.name, c.N(x.t.rev), c.N(ebitda(x.t)), pct(share(ebitda(x.t), x.t.rev))])), p.open, c.sample(at)),
    see: c.r.months ? "/mom" : "/vertical",
  };
}

function actions(c: C): Draft {
  const { f } = c, base = expected(c.units, c.done), end = outlook(c.units, c.done), mix = added(mixOf(f.book, c.units, c.at("ytd")), "state").filter(([s]) => s);
  const list = ideasFor({ months: f.year.months, done: c.done, units: c.units, names: new Map(f.structure.verticals.map((v) => [v.id, unitLabel(v)])), costs: c.costs, open: end && c.done < 12 ? addUp(base.slice(c.done)) : null, reach: reachOf(c.policies), ids: c.all ? null : [...c.ids], states: mix, today: f.today, full: f.full });
  const first = c.r.measure === "rev" ? (k: string) => k !== "EBITDA" : c.r.measure ? (k: string) => k === "EBITDA" : () => true, n = c.r.n ?? 3, best = [...list.filter((i) => first(i.kind)), ...list.filter((i) => !first(i.kind))].slice(0, n);
  if (!best.length) return { text: "Steps are worked out from the months that have ended and from the policy register. There is not enough in them yet." };
  return { text: put(`**${best.length === 1 ? "One step" : `${cap(NUMBERS[best.length] ?? String(best.length))} steps`} for ${c.who}**, each with what it is worth in your own figures:`, best.map((i, k) => `${k + 1}. **${i.title}.** ${i.amount ? `${i.why.replace(/\.$/, "")}: **${c.C(i.amount)}**, ${i.what}.` : i.why}`).join("\n"), best.length < n && "There are no more in the figures at the moment.", c.sample(c.at("ytd"))), ...(best[0].href && { see: best[0].href }) };
}

const sumOf = (l: Renewal[]) => l.reduce((t, r) => t + r.amount, 0);
/** The policies of a client that the question names. */
function client(c: C): Draft | null {
  const words = c.r.left.filter((w) => w.length > 2), at = c.at(c.r.spec.period), his = words.length ? c.mine.filter((r) => r.client !== NO_CLIENT && words.every((w) => clean(r.client).split(" ").some((x) => x === w || (w.length > 3 && x.startsWith(w)))) && (!at.length || at.includes(c.month(r.expiry)))) : [];
  if (!his.length) return null;
  c.r.left = [];
  const names = [...new Set(his.map((r) => r.client))], list = [...his].sort((a, b) => a.expiry.localeCompare(b.expiry));
  return {
    text: put(`**${lineup(names.length > 4 ? [...names.slice(0, 4), `${names.length - 4} more`] : names)}**: ${count(his.length, "policy", "policies")} worth ${c.C(sumOf(his))} of brokerage, by date of expiry.`,
      table(["Policy", "Expiry", "Renewal", c.u], list.slice(0, 12).map((r) => [`${r.product ?? "Product not named"}${names.length > 1 ? `, ${r.client}` : ""}`, day(r.expiry), r.status === "renewed" ? "Renewed" : r.status === "lost" ? "Lost" : r.expiry < c.f.today ? "No result recorded" : "Due", c.N(r.amount)])), list.length > 12 && `${list.length - 12} more follow.`),
    see: "/renewal-radar",
  };
}
/** Who brings the most, by the policies that expire this year. */
function clients(c: C): Draft {
  const by = new Map<string, { name: string; n: number; amount: number }>(), see = "/clients", all = sumOf(c.policies);
  for (const r of c.policies) if (r.client !== NO_CLIENT) { const x = by.get(r.clientId) ?? { name: r.client, n: 0, amount: 0 }; x.n++; x.amount += r.amount; by.set(r.clientId, x); }
  const list = [...by.values()].sort((a, b) => (c.r.low ? 1 : -1) * (a.amount - b.amount)), n = c.r.n ?? 5, top = list.slice(0, n); if (!list.length) return { text: `The policy register names no client of ${c.who} with a policy that expires in ${c.f.year.fy}.`, see };
  return { text: put(`**Clients of ${c.who}:** ${count(list.length, "client holds", "clients hold")} policies that expire in ${c.f.year.fy}, worth ${c.C(all)} of brokerage.${list.length > n && !c.r.low ? ` The largest ${n} bring ${pct(share(top.reduce((t, x) => t + x.amount, 0), all))} of it.` : ""}`, table(["Client", "Policies", c.u, "Share"], top.map((x) => [x.name, x.n.toLocaleString("en-IN"), c.N(x.amount), pct(share(x.amount, all))]))), see };
}
function renewals(c: C): Draft {
  // Renewals go by the calendar: "this month" is the one in hand, not the latest with books.
  const { f } = c, see = "/renewal-radar", now = c.month(f.today), said = c.r.text.match(/\b(this|current|last|previous|next|coming) (month|quarter)\b/), step = !said ? 0 : /last|prev/.test(said[1]) ? -1 : /next|com/.test(said[1]) ? 1 : 0, days = Number(c.r.text.match(/\bnext (\d{1,3}) days?\b/)?.[1]) || 0;
  const at = (said?.[2] === "month" ? [now + step] : said ? [0, 1, 2].map((i) => 3 * (Math.floor(now / 3) + step) + i) : c.r.spec.period ? c.at(c.r.spec.period) : ALL_MONTHS).filter((i) => i >= 0), here = c.mine.filter((r) => at.includes(c.month(r.expiry)));
  if (said || days) c.r.left = c.r.left.filter((w) => !/^(next|coming|days?)$/.test(w));
  if (days || step > 0) {
    const last = new Date(Date.parse(f.today) + days * 864e5).toISOString().slice(0, 10), list = (days ? c.mine.filter((r) => r.expiry <= last) : here).filter((r) => r.status === "open" && r.expiry >= f.today).sort((a, b) => b.amount - a.amount), n = c.r.n ?? 10;
    return { text: put(`**Renewals of ${c.who} due in ${days ? `the next ${days} days` : c.called(at)}:** ${list.length ? `${count(list.length, "renewal", "renewals")} worth ${c.C(sumOf(list))} of brokerage.` : "none in the policy register."}`, list.length > 0 && table(["Client", "Product line", "Expiry", c.u], list.slice(0, n).map((r) => [r.client, r.product ?? "Not recorded", day(r.expiry), c.N(r.amount)])), list.length > n && `${list.length - n} smaller ones follow.`), see };
  }
  const late = (r: Renewal) => r.status === "open" && r.expiry < f.today, due = here.filter((r) => r.status === "open" && r.expiry >= f.today), line = (r: Renewal) => `${r.client}${r.product ? `, ${r.product}` : ""}: ${c.C(r.amount)}, ${day(r.expiry)}`;
  if (!here.length) return { text: `The policy register has no renewal for ${c.who} in ${c.called(at)}.`, see };
  const won = here.filter((r) => r.status === "renewed"), lost = here.filter((r) => r.status === "lost"), open = here.filter(late), soon = (at.length < 12 ? due : c.mine.filter((r) => r.status === "open" && r.expiry >= f.today)).filter((r) => at.length < 12 || Date.parse(r.expiry) - Date.parse(f.today) <= 60 * 864e5), big = (l: Renewal[]) => [...l].sort((a, b) => b.amount - a.amount).slice(0, c.r.n ?? 5);
  return {
    text: put(`**Renewals of ${c.who}, ${c.called(at)}:** ${won.length + lost.length ? `${pct(share(sumOf(won), sumOf(won) + sumOf(lost)))} of the brokerage with a recorded result was renewed.` : "no result is recorded yet."}`,
      table(["", "Renewals", c.u], ([["Renewed", won], ["Lost", lost], ["Expired, no result recorded", open], ["Still due", due]] as [string, Renewal[]][]).map(([name, l]) => [name, l.length.toLocaleString("en-IN"), c.N(sumOf(l))])),
      soon.length > 0 && put(`**Largest due${at.length < 12 ? "" : " in the next 60 days"}**`, bullets(big(soon).map(line))), lost.length > 0 && put("**Largest lost**", bullets(big(lost).slice(0, 3).map(line)))), see,
  };
}

const added = (book: Book, by: "product" | "state"): [string, number][] => { const m = new Map<string, number>(); for (const b of book) m.set(b[by] ?? "", (m.get(b[by] ?? "") ?? 0) + b.revenue); return [...m].sort((a, b) => b[1] - a[1]); };
/** The names of a list that words of the question stand for. */
const meant = (names: string[], words: string[]) => { const w = words.filter((x) => x.length > 2 && x !== "group"); return names.filter((n) => n && clean(n).split(" ").some((p) => w.some((x) => p === x || (x.length > 4 && p.startsWith(x.slice(0, 6)))))); };
function mix(c: C, by: "product" | "state"): Draft {
  const p = period(c, "ytd"), at = p.ended, see = c.f.full ? "/sales-map" : "/dashboard"; if (!at.length) return ahead(c, p.at, p.when);
  const book = mixOf(c.f.book, c.units, at), list = added(book, by), total = list.reduce((t, [, v]) => t + v, 0), word = by === "product" ? "product line" : "state"; if (!total) return { text: `The policy register has no ${word} for ${c.who} in ${p.when}.`, see };
  const named = meant(list.map(([n]) => n), c.r.left);
  if (named.length) {
    const mine = book.filter((b) => named.includes(b[by] ?? "")), sum = mine.reduce((t, b) => t + b.revenue, 0), rank = list.filter(([n]) => n).findIndex(([n]) => n === named[0]) + 1, other = added(mine, by === "product" ? "state" : "product").filter(([n]) => n).slice(0, 4), units = new Map<string, number>();
    for (const b of mine) units.set(b.unit, (units.get(b.unit) ?? 0) + b.revenue);
    c.r.left = c.r.left.filter((w) => !named.some((n) => meant([n], [w]).length));
    return { text: put(`**${lineup(named)}, ${p.when}:** revenue of ${c.C(sum)}, ${pct(share(sum, total))} of ${c.who}${named.length === 1 ? `, rank ${rank} of ${list.filter(([n]) => n).length}` : ""}.`, bullets([units.size > 1 && `By vertical: ${lineup([...units].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([u, v]) => `${c.name(u)} ${c.C(v)}`))}.`, other.length > 0 && `By ${by === "product" ? "state" : "product line"}: ${lineup(other.map(([n, v]) => `${n} ${c.C(v)}`))}.`]), c.sample(at)), see };
  }
  return { text: put(`**Revenue by ${word} of ${c.who}, ${p.when}:** ${list[0][0] || "no name recorded"} leads with ${c.C(list[0][1])}, ${pct(share(list[0][1], total))} of the total.`, table([c.u, "Revenue", "Share"], list.slice(0, c.r.n ?? 9).map(([n, v]) => [n || "Not recorded", c.N(v), pct(share(v, total))])), p.open, c.sample(at)), see };
}

/** Several sets side by side, when the question is about more than one: a line for each, the largest vertical first. */
function severalOf(c: C, e: ReturnType<typeof plEngine>, spec: Spec, months: number[]): string | null {
  const sets = spec.pick.length > 1 || (spec.by && spec.by !== "total" && !spec.pick.length) ? blocksOf(spec, c.f.structure).filter((b) => b.kind !== "loose" && (b.units.length || b.whole)) : []; if (sets.length < 2) return null;
  const rows = sets.map((b) => {
    const [now, was] = columnsOf(e, b, spec, months).flatMap((x) => (x.type === "value" ? [x] : [])), rev = now.vals.REV_TOTAL, then = was?.vals.REV_TOTAL ?? 0, next = spec.show === "plan", growth = then > 0 ? ((rev - then) / then) * 100 : 0;
    return { rev, one: b.kind === "vertical", cells: [b.kind === "vertical" ? c.name(b.units[0]) : b.name, c.N(rev), then <= 0 ? "—" : next ? `${growth > 0 && some1(growth) ? "+" : ""}${pct(growth)}` : pct(share(rev, then)), cell(c, now, "EBITDA"), cell(c, now, "EBITDA_PCT")] };
  });
  return table([c.u, "Revenue", spec.show === "plan" ? "Growth" : "% of AOP", "EBITDA", "Margin"], [...rows.filter((r) => r.one).sort((a, b) => b.rev - a.rev), ...rows.filter((r) => !r.one)].map((r) => r.cells));
}
/** A P&L, or one line of it: the company, a group, one vertical or several side by side. */
function statementOf(c: C): Draft {
  const { f } = c, e = plEngine(f.structure, f.cost, f.impact, f.aop), spec: Spec = { ...c.r.spec, period: c.r.spec.period || (c.r.spec.show === "aop" ? "fy" : "ytd") }, months = monthsOf(spec.period, e.cost), when = whenOf(spec, e), see = builder(c, { ...spec, by: spec.by || "total" }), who = cap(c.who);
  if (spec.show === "actual-aop" && !months.some((i) => i < c.done)) return ahead(c, months, when);
  if (spec.view === "months" || c.r.months) return { text: put(`**${who}, ${when}, month by month**`, table([c.u, "Revenue", "EBITDA", "Margin"], monthly(e, blockOf(c), spec, months).map((x) => [x.label, cell(c, x, "REV_TOTAL"), cell(c, x, "EBITDA"), cell(c, x, "EBITDA_PCT")])), c.sample(months)), see };
  const sets = severalOf(c, e, spec, months), by = f.structure.groupings.find((g) => g.id === spec.by)?.name ?? "vertical";
  if (sets) return { text: put(`**${spec.pick.length ? who : `By ${by}`}, ${when}**`, sets, c.sample(months)), see };
  const cols = columnsOf(e, blockOf(c), spec, months), [now, was] = cols.flatMap((x) => (x.type === "value" ? [x.vals] : [])), aop = spec.show === "aop", its = spec.show === "actual-py" ? "last year" : "its AOP", m = c.r.measure;
  const line = c.r.line ?? (m === "rev" ? ["REV_TOTAL", "revenue"] : m === "ebitda" ? ["EBITDA", "EBITDA"] : m === "margin" ? ["EBITDA_PCT", "EBITDA margin"] : null);
  const lead = !line ? `revenue of ${c.C(now.REV_TOTAL)} and EBITDA of ${c.C(now.EBITDA)}, a margin of ${pct(now.EBITDA_PCT)}.`
    : `${line[1]} of ${line[0] === "EBITDA_PCT" ? pct(now[line[0]] ?? 0) : c.C(now[line[0]] ?? 0)}${was?.[line[0]] ? (line[0] === "EBITDA_PCT" ? `, where ${its === "last year" ? its : "the AOP"} has ${pct(was[line[0]])}` : `, ${c.against(now[line[0]] ?? 0, was[line[0]], its)}`) : ""}.`;
  return { text: put(`**${who}, ${aop ? "AOP, " : ""}${when}:** ${lead}`, statement(c, cols.map((x) => ({ ...x, label: x.label.replace("Variance %", "Variance") })), line ? ["REV_TOTAL", line[0], "EBITDA", "EBITDA_PCT"] : undefined), !aop && c.sample(months)), see };
}

const HELP = bullets([
  "**Results:** “Summarise this month's P&L for the board”, “EBITDA of each vertical in Q2”", "**Shortfalls:** “Which verticals are behind AOP and why?”", "**Cost:** “Where are our biggest cost overruns?”, “Travel cost in Q3”",
  "**The new AOP:** “How does the new AOP compare with the Latest Estimate?”", "**Business:** the year end, renewals, clients, product lines and states", "**Next steps:** “3 actions to lift EBITDA margin”", "**Pages:** “Where do I upload the policy list?”",
]);

/** The answer to the last question. One that names only a period or a vertical goes on with the question before it. */
export function answerOf(asked: string[], f: Facts): Reply {
  const now = asked[asked.length - 1] ?? "", done = f.year.months.filter((m) => m.state === "done").length, last = read(now, f, done), before = asked.slice(0, -1).reverse(), names = (x: Asked) => x.spec.pick.length + x.spec.except.length > 0 || !!x.spec.by || !!x.spec.period; let r = last;
  if (!r.topic && !r.measure && names(r)) for (const q of before) {
    const was = read(q, f, done); if (!was.topic && !was.measure) continue;
    r = { ...was, left: last.left, notes: last.notes, known: true, spec: { ...was.spec, ...(last.spec.pick.length || last.spec.by ? { by: last.spec.by, pick: last.spec.pick, except: last.spec.except } : {}), ...(last.spec.period && { period: last.spec.period }) } }; break;
  }
  // "Why?" is about what was asked before.
  else if (/^\W*(but |and |so )?why\b/.test(last.text) && !names(r)) { const was = before.map((q) => read(q, f, done)).find(names); if (was) r = { ...r, spec: { ...r.spec, by: was.spec.by, pick: was.spec.pick, except: was.spec.except, period: was.spec.period } }; }
  const open = (see?: string): Pick<Reply, "see"> => { const p = see && f.pages.find((x) => x.href === see.split(/[?#]/)[0]); return p ? { see: { href: see, label: `Open ${p.label}` } } : {}; }, there = (p: Facts["pages"][number]): Reply => ({ text: `The page for this is **${p.label}**, under ${p.section}.`, see: { href: p.href, label: `Open ${p.label}` } });
  const asks = WHERE.exec(last.text), [, view, take, todo, which] = asks ?? [], whole = byName(last.text, f); if (whole) return there(whole);
  if (asks && !((view || take) && (last.spec.pick.length > 0 || RANKED.test(last.text)))) {
    const bar = BAR.find(([words]) => words.test(last.text)); if (bar) return { text: bar[1] };
    const [page, other, third] = pagesFor(last.text, f, todo ?? "");
    // Two that fit alike are both named: payroll is entered on one page, every other cost on another.
    if (page) return (todo || which) && other?.n === page.n && third?.n !== page.n ? { ...there(page.p), text: `There are two pages for this: **${page.p.label}**, under ${page.p.section}, and **${other.p.label}**, under ${other.p.section}.` } : there(page.p);
    if (take) return { text: "Open the page with the figures. **Export** is above them." }; if (todo || which) return { text: noPage(f) };
  }
  // A name that could be two people, or is nobody's: the figures of somebody else, or of all, would be a wrong answer.
  if (r.notes.length && !r.spec.pick.length && r.notes.some((n) => /^There is no P&L for|Write the full name\.$/.test(n))) return { text: r.notes.join(" ") };
  if (r.topic === "help") return { text: put("I answer from your own MIS and AOP figures, for a month, a quarter or the year, for everything you see or for one vertical. For example:", HELP) };
  const c = about(r, f, done), stem = (w: string) => w.slice(0, 5), loose = !r.topic || r.topic === "ranking" || r.topic === "result";
  const by = !loose ? null : meant([...new Set(f.book.map((b) => b.product ?? ""))], r.left).length ? "product" : meant([...new Set(f.book.map((b) => b.state ?? ""))], r.left).length ? "state" : null;
  const head = loose && !by && f.year.costs.some((x) => clean(x.name).split(" ").some((w) => w.length > 3 && r.left.some((l) => l.length > 3 && stem(l) === stem(w))));
  const named = by || head || !(loose || r.topic === "renewals" || r.topic === "clients") ? null : client(c);
  // Only a period was understood, and the rest names a page: "cash flow this quarter".
  const page = !named && !by && !head && !r.topic && !r.measure && !r.spec.pick.length && pageFor(r.left.join(" "), f); if (page) return there(page);
  const a = named ?? (by ? mix(c, by) : r.spec.show === "actual-py" && loose ? statementOf(c) : head || r.topic === "cost" ? cost(c) : r.topic === "actions" ? actions(c) : r.topic === "renewals" ? renewals(c) : r.topic === "clients" ? clients(c) : r.topic === "paper" || r.topic === "plan" ? plan(c, r.topic === "paper")
    : r.topic === "products" ? mix(c, "product") : r.topic === "states" ? mix(c, "state") : r.topic === "outlook" ? yearEnd(c) : r.topic === "behind" ? behind(c) : r.topic === "ranking" ? ranking(c) : r.topic === "result" ? result(c) : r.topic === "lines" || r.topic === "pl" || r.known || r.measure ? statementOf(c) : null);
  if (!a && asks) return { text: noPage(f) };
  if (!a) return { text: put("This question needs the AI service, which is not available at the moment. From your own figures I can answer:", HELP) };
  return { text: put(r.notes.join(" "), a.text, r.left.length > 0 && `Not understood: ${[...new Set(r.left)].join(", ")}. The answer does not take ${r.left.length > 1 ? "these words" : "this word"} into account.${f.full ? "" : ` This login shows the figures of ${f.whose}.`}`), ...open(a.see) };
}
