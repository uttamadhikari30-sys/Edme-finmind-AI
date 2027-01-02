/**
 * Cost Control: the AOP and the actual cost by month, as Direct (Front Office), Mid Office and Support,
 * and as it reaches each vertical.
 *
 * It has two sources. Non payroll cost is what the department sheets hold: direct cost at the vertical the
 * department chose, Mid Office and Support shared by the Allocation Rules. Payroll is what Payroll Cost shows:
 * as entered there, and until a month is entered as the ledger has it. Either is in the P&L from the month Finance
 * freezes it; who may open its page sees it here before that. The screen and its Excel file both read these functions.
 */

import { HEAD_ROWS, COST_LEAVES, costBucket } from "./head-structure";
import { ALL_MONTHS, booksOf, deptOf, hasPay, payIn, planIsEstimate, planYears, scopedValues, type Dataset, type CostOverride } from "./head-data";
import type { DeptHead } from "./dept-cost";
import { PAYROLL_COST, type PayCost, type PayGroup } from "./month-cost";
import { shareOf } from "@/lib/allocation/model";
import type { Lines, Pay } from "@/lib/payroll/model";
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

/** The sheets of Cost Control. "admin" is the cost of the department sheets. */
export type ControlCat = "all" | "admin" | "payroll";
export const NON_PAYROLL = "Non Payroll Cost";
export const CONTROL: { key: ControlCat; label: string }[] = [{ key: "all", label: "All Cost" }, { key: "admin", label: NON_PAYROLL }, { key: "payroll", label: PAYROLL_COST }];
/** Payroll of months that is entered and not frozen yet, April first (lib/payroll/server.ts). */
export type OpenPay = (Lines | undefined)[];

/** A line of the sheet: twelve months from April, null while a month has no figure, and what it opens to. */
export type MonthRow = { key: string; name: string; note?: string; bucket?: Bucket; months: (number | null)[]; rows?: MonthRow[] };
type Unit = { id: string; name: string };
type Split = Record<Bucket, number>;

export const total = (r: Pick<MonthRow, "months">) => r.months.reduce<number>((t, v) => t + (v ?? 0), 0);
/** The months of a line that have a figure, April = 0. */
export const monthsIn = (r: Pick<MonthRow, "months">) => ALL_MONTHS.filter((m) => r.months[m] !== null);
const byTotal = (a: MonthRow, b: MonthRow) => total(b) - total(a);

const NONE: Pay = { fixed: 0, variable: 0 }, ctc = (p: Pay) => p.fixed + p.variable, times = (p: Pay, by: number): Pay => ({ fixed: p.fixed * by, variable: p.variable * by });
/** Where a month's actual payroll comes from: frozen, entered and not frozen, or the ledger. undefined while there is none. */
export function paySource(m: number, cost?: CostOverride, open: OpenPay = []): "frozen" | "entered" | "ledger" | undefined {
  const books = cost?.books;
  return books?.payroll?.includes(m) ? "frozen" : open[m] ? "entered" : m < (books?.done ?? 0) ? "ledger" : undefined;
}
/** One month of payroll, of the company or of a vertical with its part of what is shared. Next year's only once somebody has entered it. */
function payOf(dataset: Dataset, m: number, cost: CostOverride | undefined, id: string | undefined, open: OpenPay): PayCost | null {
  const from = dataset === "mis_actual" ? paySource(m, cost, open) : dataset !== "aop_plan" || hasPay(dataset, cost) || !planIsEstimate(cost) ? "books" : undefined;
  if (!from) return null;
  if (from !== "entered") return payIn(scopedValues(dataset, [m], cost, id === undefined ? undefined : [id]));
  // As freezing it will share it.
  const at = (k: string) => open[m]![k] ?? NONE, s = cost?.splits?.mis, revenue = cost?.books?.units.find((u) => u.id === id)?.share ?? 0;
  const mid = id === undefined ? 1 : shareOf(id, revenue, s?.mid?.pay), support = id === undefined ? 1 : shareOf(id, revenue, cost?.rules?.mis, s?.support?.pay);
  const own = id !== undefined ? at(id) : Object.entries(open[m]!).reduce((t, [k, p]) => (["mid", "common", "mgmt"].includes(k) ? t : { fixed: t.fixed + p.fixed, variable: t.variable + p.variable }), NONE);
  return { direct: own, mid: times(at("mid"), mid), support: times(at("common"), support), mgmt: times(at("mgmt"), support) };
}
/** One month of the company or of a vertical; null while there is no figure for it. */
function monthOf(dataset: Dataset, cat: ControlCat, m: number, cost: CostOverride | undefined, id: string | undefined, open: OpenPay): Split | null {
  if (cat === "admin") return deptOf(dataset, m, cost, id);
  const p = payOf(dataset, m, cost, id, open), pay = p && { direct: ctc(p.direct), mid: ctc(p.mid), support: ctc(p.support) + ctc(p.mgmt) };
  if (cat === "payroll") return pay;
  const d = deptOf(dataset, m, cost, id);
  return d && pay ? (Object.fromEntries(BUCKETS.map((b) => [b, d[b] + pay[b]])) as Split) : d ?? pay;
}
/** The company's cost of some months. */
export const companyCost = (dataset: Dataset, cat: ControlCat, months: number[], cost?: CostOverride, open: OpenPay = []) =>
  months.reduce((t, m) => { const s = monthOf(dataset, cat, m, cost, undefined, open); return s ? t + s.direct + s.mid + s.support : t; }, 0);

/** Months of the actual department cost that Finance has not frozen yet: not in the P&L, and seen by Finance only. */
export const notFrozen = (company: MonthRow | undefined, cost?: CostOverride) => (company ? monthsIn(company).filter((m) => !cost?.books?.frozen.includes(m)) : []);

/** The AOPs there are: this year's in MIS, and next year's as it is planned. Once the planned year has begun
 *  they are the same, and it is read from the plan until it is approved. */
export function aopYears(cost?: CostOverride): { dataset: Dataset; fy: string }[] {
  const now = cost?.books?.fy ?? "", { fy } = planYears(cost);
  return fy === now ? [{ dataset: planIsEstimate(cost) ? "aop_plan" : "mis_aop", fy }] : [{ dataset: "mis_aop", fy: now }, { dataset: "aop_plan", fy }];
}

/** The company first, then its verticals by cost, then what has no vertical: the rows below the company
 *  add up to it. Each opens to Direct, Mid Office and Support. Empty when there is no figure at all. */
export function controlRows(dataset: Dataset, cat: ControlCat, units: Unit[], cost?: CostOverride, open: OpenPay = []): MonthRow[] {
  const split = (id?: string) => ALL_MONTHS.map((m) => monthOf(dataset, cat, m, cost, id, open));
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

const plus = (rows: MonthRow[], has: boolean[]): (number | null)[] => has.map((on, m) => (on ? rows.reduce((t, r) => t + (r.months[m] ?? 0), 0) : null));
/** All cost, the company first: each line opens to its two sources, and those to Direct, Mid Office and Support. */
export function bothRows(dataset: Dataset, units: Unit[], cost?: CostOverride, open: OpenPay = []): MonthRow[] {
  const parts = (["admin", "payroll"] as const).map((c) => ({ name: CONTROL.find((x) => x.key === c)!.label, of: new Map(controlRows(dataset, c, units, cost, open).map((r) => [r.key, r])), c }));
  return controlRows(dataset, "all", units, cost, open).map((r) => ({ ...r, rows: parts.flatMap((p) => { const x = p.of.get(r.key); return x ? [{ ...x, key: `${r.key}-${p.c}`, name: p.name, rows: x.rows!.map((y) => ({ ...y, key: `${p.c}-${y.key}` })) }] : []; }) }));
}

const PAY_GROUP: [PayGroup, string, Bucket][] = [["direct", "Payroll of the verticals", "direct"], ["mid", "Mid Office payroll", "mid"], ["support", "Support payroll", "support"], ["mgmt", "Management payroll", "support"]];
/** Payroll as Payroll Cost has it: each group with its fixed and its variable pay, each of them open to the verticals that carry it. */
export function payRows(dataset: Dataset, units: Unit[], cost?: CostOverride, open: OpenPay = []): MonthRow[] {
  const all = (id?: string) => ALL_MONTHS.map((m) => payOf(dataset, m, cost, id, open)), whole = all(), by = units.map((u) => all(u.id)), has = whole.map(Boolean);
  return PAY_GROUP.map(([g, name, bucket]): MonthRow => {
    const rows = ([["fixed", "Fixed Pay"], ["variable", "Variable Pay"]] as const).map(([p, label]): MonthRow => {
      const months = whole.map((x) => x && x[g][p]), own = units.map((u, i) => ({ key: `${g}-${p}-${u.id}`, name: u.name, months: by[i].map((x) => x && x[g][p]) }));
      const rest = { key: `${g}-${p}-none`, name: UNASSIGNED, months: months.map((v, m) => (v === null ? null : own.reduce((t, r) => t - (r.months[m] ?? 0), v))) };
      return { key: `${g}-${p}`, name: label, months, rows: [...own.sort(byTotal), rest].filter((r) => Math.abs(total(r)) >= 1) };
    });
    return { key: g, name, bucket, months: plus(rows, has), rows };
  }).filter((r) => Math.abs(total(r)) >= 1);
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
    return { key: d.id, name: d.label, months: plus(rows, has), rows };
  }).filter((r) => r.rows!.length).sort(byTotal);
}
/** The same by expense head, each open to the departments that have it. */
export function expenseRows(departments: MonthRow[]): MonthRow[] {
  const heads = new Map<string, MonthRow>();
  for (const d of departments) for (const h of d.rows ?? []) {
    const key = h.name.toLowerCase(), one = heads.get(key) ?? { key: `head-${key}`, name: h.name, months: h.months.map((v) => (v === null ? null : 0)), rows: [] };
    one.rows!.push({ ...h, key: `${one.key}-${d.key}`, name: d.name });
    heads.set(key, { ...one, months: one.months.map((v, m) => (v === null ? null : v + (h.months[m] ?? 0))) });
  }
  return [...heads.values()].map((h) => ({ ...h, rows: h.rows!.sort(byTotal) })).sort(byTotal);
}

/** How Mid Office or Support cost reaches the verticals: by a fixed percentage rule, by the cost drivers, by
 *  revenue, as it was frozen with the AOP, or as it is booked to each vertical. */
export type Sharing = "rule" | "drivers" | "revenue" | "frozen" | "booked";
export const SHARED: Record<Sharing, string> = {
  rule: "shared by a fixed percentage rule", drivers: "shared by the cost drivers", revenue: "shared by revenue",
  frozen: "shared as frozen with the AOP", booked: "as booked to each vertical",
};
export function sharing(dataset: Dataset, cat: "admin" | "payroll", bucket: "mid" | "support", cost?: CostOverride): Sharing {
  const plan = dataset === "aop_plan", dept = cat === "admin" || (cat === "payroll" && hasPay(dataset, cost)), books = booksOf(dataset, cost), rule = cost?.rules?.[plan ? "aop" : "mis"];
  if (plan && books?.nextFixed) return cat !== "admin" || books.nextShared?.[bucket] ? "frozen" : "revenue";
  if (dept && bucket === "support" && rule) return "rule";
  return cost?.splits?.[plan ? "aop" : "mis"]?.[bucket]?.[cat === "admin" ? "other" : "pay"] ? "drivers" : dept ? "revenue" : "booked";
}
