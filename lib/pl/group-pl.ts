/** A P&L for any set of verticals side by side: groups, their verticals and their totals. The figures are those of
 *  P&L Statement, added up vertical by vertical, so a vertical can be put in another group and the P&L follows. */
import { restOf, totalName, type Structure } from "@/lib/groups";
import type { Mark } from "@/lib/marks";
import { unitLabel } from "@/lib/scope";
import { monthNames } from "@/lib/aop/plan-year";
import { namesOf, type Spec } from "./ask";
import { computeHead, LEAF_CODES, type Vals } from "./head-structure";
import { ALL_MONTHS, booksOf, closedMonths, getHeadValues, latestMonth, monthsLabel, planYears, scopedValues, type CostOverride, type Dataset } from "./head-data";
import { hasPrior, markOf, type HeadCol } from "./head-render";
import { beforeAndAfter, type PaperImpact } from "./paper";

/** One set of columns. `whole`: the company as posted, also what has no vertical. `loose`: only that. */
export type Block = { id: string; name: string; note?: string; units: string[]; level: 0 | 1; kind: "group" | "vertical" | "rest" | "loose" | "total"; whole?: boolean; /** Can be shown with its verticals. */ opens?: boolean; open?: boolean };

/** The months a question is about. */
export const monthsOf = (period: string, cost?: CostOverride): number[] =>
  period === "ftm" ? latestMonth(cost) : period === "ytd" ? closedMonths(cost) : period === "fy" ? ALL_MONTHS : [...new Set(period.split(",").map(Number).filter((m) => ALL_MONTHS.includes(m)))].sort((a, b) => a - b);
/** What they are called: a run of months by its ends, others one by one. `next`: the same months of that year. */
export function periodLabel(period: string, cost?: CostOverride, next?: string): string {
  if (period === "fy") return `Full year ${next ?? cost?.books?.fy ?? ""}`.trim();
  const m = monthsOf(period, cost), run = m.every((x, i) => !i || x === m[i - 1] + 1), named = (next && cost?.books ? { ...cost, books: { ...cost.books, months: monthNames(next) } } : cost) as CostOverride | undefined;
  return run ? monthsLabel(named, m) : m.map((x) => named?.books?.months[x] ?? "").join(", ");
}
/** Whether this is about next year's AOP. */
export const isNext = (spec: Spec) => spec.show === "plan" || spec.show === "paper";

/** The groups of a grouping once the trial moves are made. */
export function groupsOf(s: Structure, by: string, moves: Spec["moves"] = {}) {
  const g = s.groupings.find((x) => x.id === by); if (!g) return null;
  const at = new Map(s.verticals.filter((v) => moves[v.code] !== undefined).map((v) => [v.id, moves[v.code]]));
  const groups = g.groups.map((x) => ({ ...x, units: s.verticals.filter((v) => (at.has(v.id) ? at.get(v.id) === x.id : x.units.includes(v.id))).map((v) => v.id) }));
  return { ...g, groups, left: restOf({ ...g, groups }, s.verticals.map((v) => v.id)) };
}

/** The columns a question stands for, in order. */
export function blocksOf(spec: Spec, s: Structure): Block[] {
  const all = s.verticals.map((v) => v.id), of = new Map(s.verticals.map((v) => [v.id, v])), out = new Set(s.verticals.filter((v) => spec.except.includes(v.code)).map((v) => v.id));
  const g = groupsOf(s, spec.by, spec.moves), names = new Map(namesOf(s).map((n) => [n.key, n]));
  const kept = (units: string[]) => units.filter((u) => !out.has(u));
  const one = (id: string, level: 0 | 1 = 0): Block => { const v = of.get(id)!; return { id: `${level ? "in" : "v"}:${v.code}`, name: v.name, note: [v.code, v.team].filter(Boolean).join(" · "), units: [id], level, kind: "vertical" }; };
  const sets: Block[] = spec.pick.length
    ? spec.pick.flatMap((key): Block[] => {
        const n = names.get(key), moved = g?.groups.find((x) => `${spec.by}/${x.id}` === key);
        if (!n) return [];
        return key.includes("/") ? [{ id: key, name: n.name, units: kept(moved?.units ?? n.units), level: 0, kind: "group" }] : out.has(n.units[0]) ? [] : [one(n.units[0])];
      })
    : spec.by === "vertical" ? kept(all).map((u) => one(u))
    : g ? [...g.groups.map((x): Block => ({ id: `${g.id}/${x.id}`, name: x.name, units: kept(x.units), level: 0, kind: "group" })), ...(kept(g.left).length ? [{ id: `${g.id}/`, name: g.rest, units: kept(g.left), level: 0 as const, kind: "rest" as const }] : [])]
    : [];
  const shown = sets.flatMap((b): Block[] => {
    if (b.kind === "vertical") return [b];
    const opens = b.units.length > 1 || (b.units.length === 1 && of.get(b.units[0])!.name !== b.name), open = opens && (spec.open.includes("*") || spec.open.includes(b.id));
    const group = { ...b, opens, open, note: b.units.length === 1 ? (opens ? unitLabel(of.get(b.units[0])!) : of.get(b.units[0])!.code) : b.units.length ? `${b.units.length} verticals` : "No vertical" };
    return open ? [...b.units.map((u) => ({ ...one(u, 1), id: `${b.id}:${of.get(u)!.code}` })), { ...group, name: `${b.name} Total` }] : [group];
  });
  // Everything together is the company, or for a Managing Director all their verticals.
  const every = !spec.pick.length && !out.size, company = every && !s.only, units = every ? all : !spec.pick.length && spec.by === "total" ? kept(all) : [...new Set(sets.flatMap((b) => b.units))];
  if (sets.length === 1 && !company) return shown;
  return [...shown, ...(company && sets.length ? [{ id: "loose", name: "Without a vertical", note: "Posted to no vertical", units: [], level: 0 as const, kind: "loose" as const }] : []), { id: "total", name: company ? "Company Total" : (every && totalName(s)) || "Total", note: `${units.length} verticals`, units, level: 0, kind: "total", whole: company }];
}

/** Verticals counted in more than one of the chosen sets. The total has them once. */
export const twice = (blocks: Block[]) => { const n = new Map<string, number>(); for (const b of blocks) if (b.level === 0 && b.kind !== "total") for (const u of b.units) n.set(u, (n.get(u) ?? 0) + 1); return [...n].filter(([, k]) => k > 1).map(([u]) => u); };

const add = (list: Vals[], sign = 1, from: Vals = {}) => { const o: Vals = { ...from }; for (const c of LEAF_CODES) o[c] = list.reduce((t, v) => t + sign * (v[c] ?? 0), o[c] ?? 0); return o; };

/** Works the figures out once for each vertical and period, and then only adds them up. `aop` is the cost of the year
 *  the AOP in hand is compared with, where that is not this year any more. */
export function plEngine(s: Structure, cost?: CostOverride, impact: PaperImpact = {}, aop?: CostOverride) {
  const seen = new Map<string, Vals>(), plan = aop ?? cost, all = s.verticals.map((v) => v.id);
  const of = (ds: Dataset, months: number[], unit?: string, ahead = false): Vals => {
    const key = `${ds}|${months}|${unit ?? ""}|${ahead}`, c = ahead ? plan : cost; let v = seen.get(key);
    if (!v) seen.set(key, (v = unit ? scopedValues(ds, months, c, [unit]) : getHeadValues(ds, months, c)));
    return v;
  };
  const leaves = (b: Block, ds: Dataset, months: number[], ahead = false): Vals =>
    b.kind === "loose" ? add(all.map((u) => of(ds, months, u, ahead)), -1, of(ds, months, undefined, ahead)) : b.whole ? of(ds, months, undefined, ahead) : add(b.units.map((u) => of(ds, months, u, ahead)));
  const head = (b: Block, ds: Dataset, months: number[], ahead = false) => computeHead(leaves(b, ds, months, ahead));
  /** Next year's P&L before and after the consultation paper. */
  const paper = (b: Block) => { const x = beforeAndAfter(leaves(b, "aop_plan", ALL_MONTHS, true), impact, booksOf("aop_plan", plan), b.whole ? undefined : b.units); return { before: computeHead(x.before), after: computeHead(x.after) }; };
  return { cost, plan, head, paper, prior: hasPrior(cost), years: planYears(plan), fy: cost?.books?.fy ?? "", closed: cost?.books?.done ? closedMonths(cost) : [] };
}
export type PlEngine = ReturnType<typeof plEngine>;
/** The period of a P&L in words, in the year it is about. */
export const whenOf = (spec: Spec, e: PlEngine, period = spec.period) => periodLabel(period, e.cost, isNext(spec) ? e.years.fy : undefined);

/** Months that are all posted show the actual. A period with an open month shows the Latest Estimate, which is
 *  the actual up to then: a part of a year is never set against more than itself. */
export const mainOf = (e: PlEngine, months: number[]): { ds: Dataset; label: string } => (months.every((m) => e.closed.includes(m)) ? { ds: "mis_actual", label: "Actual" } : { ds: "mis_le", label: "Latest Estimate" });

/** The figures of one set, side by side. */
export function columnsOf(e: PlEngine, b: Block, spec: Spec, months: number[]): HeadCol[] {
  const col = (key: string, label: string, vals: Vals, mark?: Mark): HeadCol => ({ type: "value", key: `${b.id}|${key}`, label, vals, mark });
  const diff = (key: string, label: string, a: Vals, x: Vals, neutral = false): HeadCol => ({ type: "varPct", key: `${b.id}|${key}`, label, a, b: x, neutral, ...(neutral && { mark: "hi" }) });
  if (spec.show === "paper") { const p = e.paper(b); return [col("main", "Normal P&L", p.before, "hi"), { type: "varAmt", key: `${b.id}|impact`, label: "Consultation Paper Impact", a: p.after, b: p.before, neutral: true }, col("after", "P&L after Impact", p.after, "hi")]; }
  if (spec.show === "plan") { const a = e.head(b, "aop_plan", months, true), x = e.head(b, "mis_le", months, true); return [col("main", `${e.years.fy} AOP`, a, "hi"), col("base", `${e.years.basis} Latest Estimate`, x), diff("var", "Growth %", a, x, true)]; }
  if (spec.show === "aop") return [col("main", "AOP", e.head(b, "mis_aop", months), "aop")];
  const m = mainOf(e, months), a = e.head(b, m.ds, months), mark = markOf(m.ds);
  if (spec.show === "actual") return [col("main", m.label, a, mark)];
  if (spec.show === "actual-py") { const x = e.head(b, "mis_py", months); return [col("main", m.label, a, mark), col("base", "Prior Year", x), diff("var", "YoY %", a, x)]; }
  const x = e.head(b, "mis_aop", months);
  return [col("main", m.label, a, mark), col("base", "AOP", x, "aop"), diff("var", "Variance %", a, x)];
}

/** One set month by month, with the total of the months. */
export function monthly(e: PlEngine, b: Block, spec: Spec, months: number[]): HeadCol[] {
  const ahead = isNext(spec), ds: Dataset = ahead ? "aop_plan" : spec.show === "aop" ? "mis_aop" : mainOf(e, months).ds, names = ahead ? monthNames(e.years.fy) : e.cost?.books?.months ?? [];
  const name = (m: number) => `${names[m] ?? ""}${ds === "mis_le" && !e.closed.includes(m) ? " (estimate)" : ""}`;
  return [...months.map((m): HeadCol => ({ type: "value", key: `m${m}`, label: name(m), vals: e.head(b, ds, [m], ahead) })), { type: "value", key: "sum", label: "Total", vals: e.head(b, ds, months, ahead), mark: markOf(ds) }];
}

/** Whether anything was posted or planned without a vertical in these columns. */
export const nothing = (cols: HeadCol[]) => cols.every((c) => c.type !== "value" || LEAF_CODES.every((k) => Math.abs(c.vals[k] ?? 0) < 0.5));

export const showLabel = (show: Spec["show"], e: PlEngine, months: number[]): string => {
  const main = mainOf(e, months).label;
  return { "actual-aop": `${main} against AOP`, actual: main, aop: `${e.fy} AOP`, "actual-py": `${main} against last year`, plan: `${e.years.fy} AOP`, paper: `${e.years.fy} AOP with Consultation Paper Impact` }[show];
};
const and = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`);
/** The P&L in words, as its heading and file name. */
export function titleOf(spec: Spec, s: Structure, e: PlEngine): string {
  const names = new Map(namesOf(s).map((n) => [n.key, n.kind === "Vertical" ? unitLabel({ name: n.name, code: n.key }) : n.name])), months = monthsOf(spec.period, e.cost), of = (keys: string[]) => and(keys.map((k) => names.get(k) ?? k));
  const what = spec.pick.length ? `P&L of ${of(spec.pick)}` : spec.by === "total" ? `P&L of ${totalName(s) ?? "the company"}` : `P&L by ${spec.by === "vertical" ? "Vertical" : s.groupings.find((g) => g.id === spec.by)?.name ?? "Vertical"}`;
  const when = isNext(spec) && spec.period === "fy" ? "" : whenOf(spec, e); // the figures name the year already
  return [what + (spec.except.length ? ` without ${of(spec.except)}` : ""), when, showLabel(spec.show, e, months)].filter(Boolean).join(" · ") + (Object.keys(spec.moves).length ? " · Trial structure" : "");
}

/** The whole side by side statement: the sets, and their columns. A company that posts everything to a vertical has
 *  no column for the rest. */
export function sideBySide(e: PlEngine, s: Structure, spec: Spec) {
  const months = monthsOf(spec.period, e.cost), sets = blocksOf(spec, s).map((b) => ({ b, cols: columnsOf(e, b, spec, months) })).filter(({ b, cols }) => b.kind !== "loose" || !nothing(cols));
  return { months, sets, columns: sets.flatMap(({ b, cols }) => cols.map((c, i): HeadCol => ({ ...c, edge: !i, sum: b.kind === "total" || !!b.open }))) };
}
/** What a month by month P&L opens with: the total, or else the group that was asked for with its verticals. */
export const firstOf = <T extends { b: Block }>(sets: T[]): T | undefined => sets.find((x) => x.b.kind === "total") ?? sets.find((x) => x.b.open) ?? sets[0];
/** The lines of the summary. */
export const LINES: { code: string; name: string }[] = [{ code: "REV_TOTAL", name: "Revenue" }, { code: "NET_FEES", name: "Net Revenue" }, { code: "CM1", name: "Contribution Margin 1" }, { code: "CM2", name: "Contribution Margin 2" }, { code: "EBITDA", name: "EBITDA" }, { code: "EBITDA_PCT", name: "EBITDA %" }];
/** A percentage is compared in points. */
export const forLine = (c: HeadCol, code: string): HeadCol => (code.endsWith("_PCT") && c.type === "varPct" ? { ...c, type: "varAmt" } : c);
