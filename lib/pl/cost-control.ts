/**
 * Cost Control: the AOP and the actual cost by month, as Direct (Front Office), Mid Office and Support,
 * and as it reaches each vertical.
 *
 * Administrative cost is what the department sheets hold: direct cost at the vertical the department
 * chose, Mid Office and Support shared by the Allocation Rules. Its actual is in the P&L from the month
 * Finance freezes it; Finance, the CFO and the Owner see it here before that. Payroll is as entered on Payroll
 * Cost: a month once Finance has frozen it, the AOP at once. Before that, and for travel, it is the ledger's and the
 * AOP's. The screen and its Excel file both read these functions.
 */

import { HEAD_ROWS, COST_LEAVES, costBucket, type Vals } from "./head-structure";
import { ALL_MONTHS, booksOf, deptOf, hasPay, planIsEstimate, planYears, scopedValues, type Dataset, type CostOverride } from "./head-data";
import type { DeptHead } from "./dept-cost";
import { PLATFORM } from "@/lib/scope";
import { UNASSIGNED } from "@/lib/unassigned";
import { DEPARTMENTS } from "@/lib/dept-costs/model";

export type CostCat = "payroll" | "travel" | "admin";
export type Bucket = "direct" | "mid" | "support";
export type CostHead = { code: string; label: string; bucket: Bucket; cat: CostCat };

export const BUCKETS: Bucket[] = ["direct", "mid", "support"];
export const BUCKET_LABEL: Record<Bucket, string> = { direct: "Direct · Front Office", mid: "Allocated · Mid Office", support: "Allocated · Support" };

function catOf(code: string): CostCat {
  if (code.endsWith("_NP_TRAVEL")) return "travel";
  if (code.endsWith("_NP_OTHER")) return "admin";
  return "payroll";
}
function officeLabel(code: string): string {
  if (code.startsWith("FO_")) return "Front Office";
  if (code.startsWith("MO_")) return "Mid Office";
  if (code.startsWith("CC_MGMT_")) return "Common · Mgmt";
  if (code.startsWith("CC_SUP_")) return "Common · Support";
  if (code.startsWith("CC_")) return "Common";
  return "";
}
const LEAF_LABEL: Record<string, string> = Object.fromEntries(HEAD_ROWS.map((r) => [r.code, r.label]));

/** Every editable cost head, with its category and Direct/Mid/Support bucket. */
export const COST_HEADS: CostHead[] = COST_LEAVES.map((code) => ({
  code,
  cat: catOf(code),
  bucket: (costBucket(code) ?? "support") as Bucket,
  label: `${officeLabel(code)} · ${LEAF_LABEL[code] ?? code}`,
}));

/** The name of a head within Mid Office or Support, where the office itself is the heading. */
export const headName = (code: string) => `${code.startsWith("CC_MGMT_") ? "Management payroll · " : code.startsWith("CC_SUP_") ? "Support payroll · " : code.includes("_PAY_") ? "Payroll · " : ""}${LEAF_LABEL[code] ?? code}`;

export function headsForCat(cat: CostCat): CostHead[] {
  return COST_HEADS.filter((h) => h.cat === cat);
}

export const COST_CATS: { key: CostCat; label: string; note: string }[] = [
  { key: "admin", label: "Administrative Cost", note: "All other cost, such as rent, technology and services." },
  { key: "payroll", label: "Payroll Cost", note: "Fixed and variable pay, joining bonus, LTIP and car." },
  { key: "travel", label: "Travel Cost", note: "Travelling of front office, mid office and support." },
];

/** A line of the sheet: twelve months from April, null while a month has no figure, and what it opens to. */
export type MonthRow = { key: string; name: string; note?: string; bucket?: Bucket; months: (number | null)[]; rows?: MonthRow[] };
type Unit = { id: string; name: string };
type Split = Record<Bucket, number>;

export const total = (r: Pick<MonthRow, "months">) => r.months.reduce<number>((t, v) => t + (v ?? 0), 0);
/** The months of a line that have a figure, April = 0. */
export const monthsIn = (r: Pick<MonthRow, "months">) => ALL_MONTHS.filter((m) => r.months[m] !== null);
const byTotal = (a: MonthRow, b: MonthRow) => total(b) - total(a);

/** Actual cost is shown for the months that have ended and are posted. */
const posted = (dataset: Dataset, m: number, cost?: CostOverride) => dataset !== "mis_actual" || m < (booksOf(dataset, cost)?.done ?? 0);
const add = (v: Vals, cat: CostCat): Split => {
  const s: Split = { direct: 0, mid: 0, support: 0 };
  for (const h of COST_HEADS) if (h.cat === cat) s[h.bucket] += v[h.code] ?? 0;
  return s;
};

/** One month of the company or of a vertical; null while there is no figure for it. */
const monthOf = (dataset: Dataset, cat: CostCat, m: number, cost?: CostOverride, id?: string): Split | null =>
  cat === "admin" ? deptOf(dataset, m, cost, id) : posted(dataset, m, cost) ? add(scopedValues(dataset, [m], cost, id === undefined ? undefined : [id]), cat) : null;
/** The company's cost of some months. */
export const companyCost = (dataset: Dataset, cat: CostCat, months: number[], cost?: CostOverride) =>
  months.reduce((t, m) => { const s = monthOf(dataset, cat, m, cost); return s ? t + s.direct + s.mid + s.support : t; }, 0);

/** Months of the actual administrative cost that Finance has not frozen yet: not in the P&L, and seen by Finance only. */
export const notFrozen = (company: MonthRow | undefined, cost?: CostOverride) => (company ? monthsIn(company).filter((m) => !cost?.books?.frozen.includes(m)) : []);

/** The AOPs there are: this year's in MIS, and next year's as it is planned. Once the planned year has begun
 *  they are the same, and it is read from the plan until it is approved. */
export function aopYears(cost?: CostOverride): { dataset: Dataset; fy: string }[] {
  const now = cost?.books?.fy ?? "", { fy } = planYears(cost);
  return fy === now ? [{ dataset: planIsEstimate(cost) ? "aop_plan" : "mis_aop", fy }] : [{ dataset: "mis_aop", fy: now }, { dataset: "aop_plan", fy }];
}

/** The company first, then its verticals by cost, then what has no vertical: the rows below the company
 *  add up to it. Each opens to Direct, Mid Office and Support. Empty when there is no figure at all. */
export function controlRows(dataset: Dataset, cat: CostCat, units: Unit[], cost?: CostOverride): MonthRow[] {
  const split = (id?: string) => ALL_MONTHS.map((m) => monthOf(dataset, cat, m, cost, id));
  const line = (key: string, name: string, s: (Split | null)[]): MonthRow => ({
    key, name, months: s.map((v) => v && v.direct + v.mid + v.support),
    rows: BUCKETS.map((b) => ({ key: `${key}-${b}`, name: BUCKET_LABEL[b], bucket: b, months: s.map((v) => v && v[b]) })),
  });
  const whole = split(), by = units.map((u) => split(u.id)), company = line("all", PLATFORM, whole);
  if (Math.abs(total(company)) < 1) return [];
  const left = whole.map((v, m) => v && (Object.fromEntries(BUCKETS.map((b) => [b, by.reduce((t, s) => t - (s[m]?.[b] ?? 0), v[b])])) as Split));
  const rest = line("none", UNASSIGNED, left);
  return [company, ...units.map((u, i) => line(u.id, u.name, by[i])).sort(byTotal), ...(rest.rows!.some((r) => Math.abs(total(r)) >= 1) ? [rest] : [])];
}

/** Direct, Mid Office and Support by cost head, each head open to the verticals that carry it. */
export function headRows(dataset: Dataset, cat: CostCat, units: Unit[], cost?: CostOverride): MonthRow[] {
  const values = (id?: string) => ALL_MONTHS.map((m) => (posted(dataset, m, cost) ? scopedValues(dataset, [m], cost, id === undefined ? undefined : [id]) : null));
  const whole = values(), by = units.map((u) => values(u.id)), of = (v: (Vals | null)[], code: string) => v.map((x) => x && (x[code] ?? 0));
  const heads = headsForCat(cat).map((h) => {
    const months = of(whole, h.code), own = units.map((u, i) => ({ key: `${h.code}-${u.id}`, name: u.name, months: of(by[i], h.code) }));
    const rest = { key: `${h.code}-none`, name: UNASSIGNED, months: months.map((v, m) => (v === null ? null : own.reduce((t, r) => t - (r.months[m] ?? 0), v))) };
    return { key: h.code, name: h.label, bucket: h.bucket, months, rows: [...own.sort(byTotal), rest].filter((r) => Math.abs(total(r)) >= 1) };
  }).filter((r) => Math.abs(total(r)) >= 1);
  return BUCKETS.map((b): MonthRow => {
    const rows = heads.filter((h) => h.bucket === b);
    return { key: b, name: BUCKET_LABEL[b], bucket: b, months: whole.map((v, m) => (v ? rows.reduce((t, r) => t + (r.months[m] ?? 0), 0) : null)), rows };
  }).filter((r) => r.rows!.length);
}

/** The department sheets line by line: each department, open to its expense heads and where each one goes. */
export function departmentRows(dataset: Dataset, heads: DeptHead[], units: Unit[], cost?: CostOverride): MonthRow[] {
  const has = ALL_MONTHS.map((m) => deptOf(dataset, m, cost) !== null), name = new Map(units.map((u) => [u.id, u.name]));
  const months = (h: DeptHead) => has.map((on, m) => (!on ? null : dataset === "mis_actual" ? h.actual[m] ?? 0 : (dataset === "aop_plan" ? h.next : h.aop) / 12));
  const goes = (h: DeptHead) => {
    const own = h.to.filter((t) => t !== "mid" && t !== "common").map((t) => name.get(t) ?? UNASSIGNED).sort(), some = own.length > 3 ? `${own.slice(0, 3).join(", ")} and ${own.length - 3} more` : own.join(", ");
    return [own.length ? `Direct: ${some}` : "", h.to.includes("mid") ? "Mid Office" : "", h.to.includes("common") ? "Support" : ""].filter(Boolean).join(" · ");
  };
  return DEPARTMENTS.map((d): MonthRow => {
    const rows = heads.filter((h) => h.department === d.id).map((h) => ({ key: `${d.id}-${h.head}`, name: h.head, note: goes(h), months: months(h) })).filter((r) => Math.abs(total(r)) >= 1).sort(byTotal);
    return { key: d.id, name: d.label, months: has.map((on, m) => (on ? rows.reduce((t, r) => t + (r.months[m] ?? 0), 0) : null)), rows };
  }).filter((r) => r.rows!.length).sort(byTotal);
}

/** How Mid Office or Support cost reaches the verticals: by a fixed percentage rule, by the cost drivers, by
 *  revenue, as it was frozen with the AOP, or as it is booked to each vertical. */
export type Sharing = "rule" | "drivers" | "revenue" | "frozen" | "booked";
export const SHARED: Record<Sharing, string> = {
  rule: "shared by a fixed percentage rule", drivers: "shared by the cost drivers", revenue: "shared by revenue",
  frozen: "shared as frozen with the AOP", booked: "as booked to each vertical",
};
export function sharing(dataset: Dataset, cat: CostCat, bucket: "mid" | "support", cost?: CostOverride): Sharing {
  const plan = dataset === "aop_plan", dept = cat === "admin" || (cat === "payroll" && hasPay(dataset, cost)), books = booksOf(dataset, cost), rule = cost?.rules?.[plan ? "aop" : "mis"];
  if (plan && books?.nextFixed) return cat !== "admin" || books.nextShared?.[bucket] ? "frozen" : "revenue";
  if (dept && bucket === "support" && rule) return "rule";
  return cost?.splits?.[plan ? "aop" : "mis"]?.[bucket] ? "drivers" : dept ? "revenue" : "booked";
}
