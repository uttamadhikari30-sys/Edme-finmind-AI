/**
 * The figures behind every contribution-margin P&L.
 *
 * Revenue and cost come from the ledger and the AOP (lib/pl/books.ts), month by month
 * and vertical by vertical, so these statements always agree with the dashboard. The
 * ledger holds payroll, travel and other cost as three totals; the Cost Control
 * percentages decide how each total is split between the P&L heads, never how much it is.
 * Once Finance has frozen a month, its other cost is that of the department sheets and its payroll
 * that of Payroll Cost, which say themselves what is Direct, Mid Office and Support, and what is
 * fixed and variable pay (lib/pl/month-cost.ts). Distribution fees are no cost head: they come off the revenue of
 * the Retail verticals, before Contribution Margin 1 (lib/pl/fees.ts).
 *
 *   mis_actual: posted to the ledger this year
 *   mis_aop:    this year's AOP
 *   mis_py:     last year's ledger, where there is one
 *   mis_le:     Latest Estimate: ended months as posted, the rest by lib/estimate.ts
 *   aop_plan:   next year: each vertical's saved plan (lib/aop/phasing.ts), and until the AOP is
 *               approved the Latest Estimate plus growth for what has not been entered. Both fall
 *               over the months by the same rules (lib/aop/months.ts)
 */

import { LEAF_CODES, COST_LEAVES, costBucket, costPart, type Vals } from "./head-structure";
import { KINDS, sumOf, type Amounts, type Books, type CostKind, type Kind, type UnitBook } from "./books";
import type { Pay } from "./kinds";
import { PAY_GROUPS, type PayCost, type PayGroup, type SheetCost, type Split } from "./month-cost";
import { shareOf, type Methods, type Purpose, type Splits } from "@/lib/allocation/model";
import { atPace, feeShare, paceOf } from "@/lib/estimate";
import { splitFor } from "@/lib/aop/month-split";
import { add, pattern, spread } from "@/lib/aop/months";

export type Dataset = "mis_actual" | "mis_aop" | "mis_py" | "mis_le" | "aop_plan";

/** Cost settings are kept for this year ("actual") and for next year's AOP ("plan"). */
export type CostProfile = "actual" | "plan";

/** Growth over the Latest Estimate, for next year where nothing has been planned yet. */
export const PLAN_GROWTH = 1.15;

/**
 * What the figures depend on. `actual` and `plan` hold each cost head as a percentage of
 * revenue; `plan` lists only the heads Finance has set for next year.
 */
export type CostOverride = Partial<Record<CostProfile, Record<string, number>>> & {
  dept?: DeptCosts; splits?: Splits; /** What the splits go by, in words. */ methods?: Methods; books?: Books;
  /** The fixed percentage rule of MIS and of the AOP, for the common cost of departments and payroll. */
  rules?: Partial<Record<Purpose, Record<string, number>>>;
  /** The books behind the AOP in hand, once its year has begun (lib/aop/plan-year.ts). Until then `books` has both. */
  ahead?: Books;
  /** For a Business Head or Managing Director, where cost drivers or a fixed percentage rule share cost: the part of each
   *  of their verticals by head and month, worked out from the whole company on the server. */
  allocated?: Partial<Record<Dataset, Record<string, Record<string, number[]>>>>;
};
/** The books a dataset is read from. */
export const booksOf = (dataset: Dataset, cost?: CostOverride): Books | undefined => (dataset === "aop_plan" ? cost?.ahead : undefined) ?? cost?.books;

/**
 * The approved AOP of the departments, in rupees for the full year. It is part of the AOP in
 * MIS, not on top of it: an admin head shows at least what has been approved.
 *   direct: charged to the vertical the department chose
 *   mid:    Mid Office, allocated by its cost drivers, else by revenue
 *   common: Support, by a fixed percentage rule if there is one, else as Mid Office is
 */
export type DeptCost = { direct: number; directByBu: Record<string, number>; mid: number; common: number; commonSplit?: Record<string, number> };
/** This year's and next year's. rule: the fixed percentage rule of MIS. The actual cost is in the books, by month. */
export type DeptCosts = { aop?: DeptCost; next?: DeptCost; rule?: Record<string, number> };
export const DEPT_DIRECT_LEAF = "FO_NP_OTHER";
export const DEPT_MID_LEAF = "MO_NP_OTHER";
export const DEPT_COMMON_LEAF = "CC_NP_OTHER";

export const ALL_MONTHS = Array.from({ length: 12 }, (_, i) => i);
/** Year to date: the months that have ended, or the first month while none has. */
export const closedMonths = (cost?: CostOverride) => ALL_MONTHS.slice(0, Math.max(1, cost?.books?.done ?? 0));
/** The latest month that has ended. */
export const latestMonth = (cost?: CostOverride) => closedMonths(cost).slice(-1);
/** Whether actuals of these months can still change. Empty without a ledger. */
export const standing = (cost: CostOverride | undefined, months: number[]) => (!cost?.books ? "" : months.every((m) => cost.books!.closed.includes(m)) ? "Final" : "Provisional");
/** "Nov 2026" or "Apr to Nov 2026". */
export function monthsLabel(cost: CostOverride | undefined, idx: number[]): string {
  const from = cost?.books?.months[idx[0]] ?? "", to = cost?.books?.months[idx[idx.length - 1]] ?? "", [m, y] = from.split(" ");
  return from === to ? to : `${y === to.split(" ")[1] ? m : from} to ${to}`;
}

/** A month's department AOP for a dataset. A department plans one amount for the year, so it is the same
 *  every month. The Latest Estimate has it for the months still open. */
function deptFor(dataset: Dataset, m: number, cost?: CostOverride): DeptCost | undefined {
  const d = cost?.dept;
  if (!d || dataset === "mis_py" || dataset === "mis_actual" || (dataset === "mis_le" && m < (cost?.books?.done ?? 0))) return undefined;
  const year = dataset === "aop_plan" ? d.next : d.aop;
  if (!year) return undefined;
  return { ...year, direct: year.direct / 12, mid: year.mid / 12, common: year.common / 12, directByBu: Object.fromEntries(Object.entries(year.directByBu).map(([k, v]) => [k, v / 12])) };
}
const LEAF_OF: Record<string, keyof Split> = { [DEPT_DIRECT_LEAF]: "direct", [DEPT_MID_LEAF]: "mid", [DEPT_COMMON_LEAF]: "support" };
const NOTHING: Split = { direct: 0, mid: 0, support: 0 };
const addUp = (list: (SheetCost | undefined)[]): Split => list.reduce<Split>((t, s) => (s ? { direct: t.direct + s.direct, mid: t.mid + s.mid, support: t.support + s.support } : t), NOTHING);
/** The cost Finance has frozen for a month that a dataset shows as it was; undefined where the ledger's stands. */
function frozenOf(dataset: Dataset, m: number, u: UnitBook, books: Books): SheetCost | undefined {
  const s = dataset === "mis_py" ? u.sheet?.prior?.[m] : dataset === "mis_actual" || (dataset === "mis_le" && m < books.done) ? u.sheet?.actual?.[m] : undefined;
  return s?.frozen ? s : undefined;
}
/** The part of the revenue that is posted to a vertical: all of it, unless some was posted without one. A Business
 *  Head knows their own share only. */
const assigned = (books?: Books) => (books?.whole ? sumOf(books.units.map((u) => (u.id ? u.share : 0))) : 1);
/** What a fixed percentage rule finds of the departments' common cost in the AOP of a vertical. The verticals hold
 *  it in full between them: by revenue, or in equal parts while there is none. */
function commonIn(books: Books): (u: UnitBook) => number {
  const all = assigned(books), n = books.units.filter((u) => u.id).length;
  return (u) => (!u.id ? 0 : all > 0 ? u.share / all : 1 / n);
}
/** What the department sheets hold for a month: of the company, or of one vertical with its part of
 *  what is shared. null when there is nothing for it. */
export function deptOf(dataset: Dataset, m: number, cost: CostOverride | undefined, unit?: string): Split | null {
  if (dataset === "mis_actual") {
    const units = cost?.books?.units ?? [], list = units.map((u) => u.sheet?.actual?.[m]);
    return list.some(Boolean) ? addUp(unit === undefined ? list : [units.find((u) => u.id === unit)?.sheet?.actual?.[m]]) : null;
  }
  const d = deptFor(dataset, m, cost);
  if (!d) return null;
  if (unit === undefined) return { direct: d.direct, mid: d.mid, support: d.common };
  const plan = dataset === "aop_plan", split = cost?.splits?.[plan ? "aop" : "mis"], books = booksOf(dataset, cost), own = books?.units.find((u) => u.id === unit)?.share ?? 0, kept = plan ? books?.nextShared : undefined;
  // Next year's is shared in full, as in the plans (lib/pl/dept-cost.ts).
  const all = plan ? assigned(books) : 1, revenue = all > 0 ? own / all : 0;
  return { direct: d.directByBu[unit] ?? 0, mid: d.mid * shareOf(unit, revenue, kept?.mid, split?.mid?.other), support: d.common * shareOf(unit, revenue, kept?.support, d.commonSplit, split?.support?.other) };
}
/** Department costs that the P&L of a dataset holds over the given months, in rupees. */
export function deptTotal(dataset: Dataset, months: number[], cost?: CostOverride): Pick<DeptCost, "direct" | "mid" | "common"> {
  const t = { direct: 0, mid: 0, common: 0 }, books = booksOf(dataset, cost);
  for (const m of months) {
    const d = deptFor(dataset, m, cost), f = addUp(books?.units.map((u) => frozenOf(dataset, m, u, books)) ?? []);
    t.direct += (d?.direct ?? 0) + f.direct; t.mid += (d?.mid ?? 0) + f.mid; t.common += (d?.common ?? 0) + f.support;
  }
  return t;
}

// Each cost head as a percentage of revenue, until Finance sets its own under Expense Heads.
const PCT: Record<string, number> = {
  FO_PAY_FIX: 19, FO_PAY_VR: 8, FO_PAY_VJB: 3.5, FO_PAY_RI: 1.5, FO_PAY_LTIP: 2, FO_PAY_CAR: 1,
  FO_NP_TRAVEL: 7, FO_NP_OTHER: 4,
  MO_PAY_FIX: 9, MO_PAY_VR: 3, MO_PAY_VJB: 1.5, MO_PAY_LTIP: 1, MO_PAY_CAR: 0.5,
  MO_NP_TRAVEL: 3, MO_NP_OTHER: 2,
  CC_MGMT_FIX: 6, CC_MGMT_VR: 2.5, CC_MGMT_VJB: 1, CC_MGMT_CAR: 0.5,
  CC_SUP_FIX: 7, CC_SUP_VR: 3, CC_SUP_VJB: 1, CC_SUP_LTIP: 0.5, CC_SUP_CAR: 0.5,
  CC_NP_TRAVEL: 2.8, CC_NP_OTHER: 2.5,
};
const HEADS: Record<"pay" | "travel" | "other", string[]> = {
  pay: COST_LEAVES.filter((c) => !c.includes("_NP_")),
  travel: COST_LEAVES.filter((c) => c.endsWith("_NP_TRAVEL")),
  other: COST_LEAVES.filter((c) => c.endsWith("_NP_OTHER")),
};

const COST_KINDS = ["pay", "travel", "other"] as const;
const revenueOf = (a: Amounts, m: number) => a.sales[m] + a.consult[m];
const costOf = (a: Amounts, m: number) => a.pay[m] + a.travel[m] + a.other[m];

const REVENUE_KINDS = ["sales", "consult"] as const;

/** The Latest Estimate (lib/estimate.ts) of a vertical, for each kind of revenue and cost.
 *  Within a month the kinds are split as its AOP is, or as the actual where it has none. Distribution fees follow its revenue. */
function estimate(done: number): (u: UnitBook, k: Kind, m: number) => number {
  const over = (a: Amounts, f: (a: Amounts, m: number) => number, to = 12) => ALL_MONTHS.slice(0, to).reduce((t, m) => t + f(a, m), 0);
  const year = (a: Amounts) => ALL_MONTHS.map((m) => revenueOf(a, m));
  const paces = new Map<UnitBook, Record<"rev" | "cost", ReturnType<typeof paceOf>> & { fees: (m: number) => number }>();
  const paceFor = (u: UnitBook) => {
    if (!paces.has(u)) paces.set(u, { rev: paceOf(over(u.actual, revenueOf, done), over(u.aop, revenueOf, done), over(u.aop, revenueOf), done), cost: paceOf(over(u.actual, costOf, done), over(u.aop, costOf, done), over(u.aop, costOf), done), fees: feeShare({ rev: year(u.actual), planRev: year(u.aop), fees: u.actual.fees, planFees: u.aop.fees }, done) });
    return paces.get(u)!;
  };
  return (u, k, m) => {
    if (m < done) return u.actual[k][m];
    if (k === "fees") return (u.typed?.[m] ?? atPace(paceFor(u).rev, revenueOf(u.aop, m))) * paceFor(u).fees(m);
    const rev = k === "sales" || k === "consult", kinds: readonly Kind[] = rev ? REVENUE_KINDS : COST_KINDS;
    const planned = kinds.reduce((t, x) => t + u.aop[x][m], 0), total = (rev ? u.typed?.[m] : null) ?? atPace(paceFor(u)[rev ? "rev" : "cost"], planned);
    const by = (x: Kind) => (planned > 0 ? u.aop[x][m] : sumOf(u.actual[x].slice(0, done))), all = kinds.reduce((t, x) => t + by(x), 0);
    return all > 0 ? (total * by(k)) / all : k === kinds[0] ? total : 0;
  };
}

/** Next year of a vertical that has saved no plan: its Latest Estimate plus growth, by month as every AOP falls. Advisory
 *  fees keep the months they have this year. */
function grown(u: UnitBook, le: (u: UnitBook, k: Kind, m: number) => number, books: Books) {
  const by = Object.fromEntries(KINDS.map((k) => [k, ALL_MONTHS.map((m) => le(u, k, m) * PLAN_GROWTH)])) as Amounts, year = sumOf(by.sales), all = year + sumOf(by.consult);
  const falls = pattern(ALL_MONTHS.map((m) => revenueOf(u.aop, m)), by.sales), fresh = spread(year * u.newShare, pattern(splitFor(books.split, u.id), falls));
  const sales = add(fresh, spread(year * (1 - u.newShare), pattern(u.renews, falls))), part = u.feeRate ?? (all > 0 ? sumOf(by.fees) / all : 0);
  return { fresh, sales, consult: by.consult, fees: sales.map((v, m) => (v + by.consult[m]) * part), cost: (k: CostKind) => sumOf(by[k]) / 12 };
}

/** Splits a total over heads by weight, keeping each at or above its floor. The parts
 *  always add back to the total; floors above it are scaled down to fit. */
function fit(total: number, weights: number[], floors: number[]): number[] {
  const w = sumOf(weights), floor = sumOf(floors);
  const even = weights.map((x) => (w > 0 ? x / w : 1 / weights.length) * total);
  if (total <= 0 || floor <= 0) return even;
  if (floor >= total) return floors.map((f) => (f / floor) * total);
  const at = even.map((v, i) => Math.max(v, floors[i])), over = sumOf(at) - total, room = sumOf(at) - floor;
  return at.map((v, i) => v - (over * (v - floors[i])) / room);
}

const weights = (cost: CostOverride | undefined, heads: string[], plan: boolean) => {
  const own = (code: string) => (plan ? cost?.plan?.[code] : undefined) ?? cost?.actual?.[code] ?? PCT[code] ?? 0;
  const w = heads.map(own);
  return w.some((x) => x > 0) ? w : heads.map((c) => PCT[c] ?? 0);
};

/** The heads that fixed and variable pay go to. The Expense Heads split an amount between them. */
const PAY_HEADS: Record<PayGroup, Record<keyof Pay, string[]>> = {
  direct: { fixed: ["FO_PAY_FIX", "FO_PAY_CAR"], variable: ["FO_PAY_VR", "FO_PAY_VJB", "FO_PAY_RI", "FO_PAY_LTIP"] },
  mid: { fixed: ["MO_PAY_FIX", "MO_PAY_CAR"], variable: ["MO_PAY_VR", "MO_PAY_VJB", "MO_PAY_LTIP"] },
  support: { fixed: ["CC_SUP_FIX", "CC_SUP_CAR"], variable: ["CC_SUP_VR", "CC_SUP_VJB", "CC_SUP_LTIP"] },
  mgmt: { fixed: ["CC_MGMT_FIX", "CC_MGMT_CAR"], variable: ["CC_MGMT_VR", "CC_MGMT_VJB"] },
};
/** The payroll in P&L values, by group, as Payroll Cost shows it: a car is fixed pay; bonus, incentive and LTIP are variable pay. */
export const payIn = (v: Vals): PayCost => Object.fromEntries(PAY_GROUPS.map((g) => [g, Object.fromEntries((["fixed", "variable"] as const).map((p) => [p, PAY_HEADS[g][p].reduce((t, c) => t + (v[c] ?? 0), 0)]))])) as PayCost;
const GROUP_OF = Object.fromEntries(PAY_GROUPS.flatMap((g) => [...PAY_HEADS[g].fixed, ...PAY_HEADS[g].variable].map((code) => [code, g]))) as Record<string, PayGroup>;
/** One month of entered payroll on those heads; `pay` is for the month, or with `of` 12 for the year. */
function payHeads(pay: Partial<PayCost>, cost: CostOverride | undefined, plan: boolean, of = 1): [string, number][] {
  return PAY_GROUPS.flatMap((g) => (["fixed", "variable"] as const).flatMap((part) => {
    const heads = PAY_HEADS[g][part], v = (pay[g]?.[part] ?? 0) / of;
    return v ? fit(v, weights(cost, heads, plan), heads.map(() => 0)).map((x, i): [string, number] => [heads[i], x]) : [];
  }));
}
/** The payroll of a month on its heads where it was entered: the total is the P&L's, and the entry says what it is made of.
 *  In an AOP approved here, what is above the entered payroll is new hiring. undefined where nothing was entered. */
function enteredPay(dataset: Dataset, m: number, u: UnitBook, total: number, cost: CostOverride | undefined, books: Books): [string, number][] | undefined {
  const past = dataset === "mis_py" || dataset === "mis_actual" || (dataset === "mis_le" && m < books.done);
  const month = past ? u.pay?.[dataset === "mis_py" ? "prior" : "actual"]?.[m] : undefined, year = past ? undefined : u.pay?.aop;
  const heads = month ? payHeads(month, cost, false) : year ? payHeads(year, cost, false, 12) : [], sum = heads.reduce((t, [, v]) => t + v, 0);
  const more = year ? u.aop.pay[m] - sum : 0, hires = more > 0.005 ? more : 0, own = HEADS.pay.filter((code) => GROUP_OF[code] === "direct");
  if (sum + hires <= 0) return undefined;
  if (hires) fit(hires, weights(cost, own, false), own.map(() => 0)).forEach((v, i) => heads.push([own[i], v]));
  return heads.map(([code, v]) => [code, (v * total) / (sum + hires)]);
}
/** Next year's payroll of a vertical as far as it is entered: its own team, and its part of the others by the Allocation
 *  Rules of the AOP, or as the plans hold it once that is frozen. What is missing is estimated. */
function teamOf(u: UnitBook, cost: CostOverride | undefined, books: Books): Partial<PayCost> {
  const t = books.team, none: Pay = { fixed: 0, variable: 0 };
  if (!t) return u.team ?? {};
  if (books.nextFixed) return { direct: none, mid: none, support: none, mgmt: none, ...u.team };
  const split = cost?.splits?.aop, revenue = commonIn(books)(u), mid = shareOf(u.id ?? "", revenue, split?.mid?.pay), rest = shareOf(u.id ?? "", revenue, cost?.rules?.aop, split?.support?.pay), part = (p: Pay, by: number): Pay => ({ fixed: p.fixed * by, variable: p.variable * by });
  return { direct: u.team?.direct ?? none, mid: part(t.mid, mid), support: part(t.support, rest), mgmt: part(t.mgmt, rest) };
}
/** Whether a dataset holds payroll that Finance entered on Payroll Cost. */
export const hasPay = (dataset: Dataset, cost?: CostOverride): boolean => {
  const books = booksOf(dataset, cost);
  return !books ? false : dataset === "mis_actual" ? books.payroll?.length > 0 : dataset === "mis_aop" ? books.units.some((u) => u.pay?.aop) : dataset === "aop_plan" ? !!books.team || books.units.some((u) => u.team) : false;
};

/** `kept` is the part of each head that was shared between the verticals as it was entered. */
type Booked = { all: Vals; kept: Vals };
/** Every P&L head of some verticals over some months, as booked to them. */
function booked(dataset: Dataset, months: number[], cost: CostOverride | undefined, units: UnitBook[]): Booked {
  const zero = (): Vals => Object.fromEntries(LEAF_CODES.map((c) => [c, 0])), out = zero(), kept = zero();
  const keep = (code: string, v: number) => { out[code] += v; kept[code] += v; };
  const books = booksOf(dataset, cost);
  if (!books) return { all: out, kept };
  const plan = dataset === "aop_plan", le = dataset === "mis_le" || plan ? estimate(books.done) : null, held = commonIn(books);
  for (const u of units) {
    const given = plan ? u.next : undefined, team = plan ? teamOf(u, cost, books) : {}, teamHeads = payHeads(team, cost, true, 12);
    if (plan && books.nextApproved && !given) continue;
    const ahead = plan ? grown(u, le!, books) : null, sold = given?.revenue ?? ahead?.sales, newly = given?.fresh ?? ahead?.fresh, earned = ahead ? sumOf(sold!) + (given ? 0 : sumOf(ahead.consult)) : 0;
    const amount = (k: Kind, m: number): number =>
      ahead ? (k === "sales" ? sold![m] : k === "consult" ? (given ? 0 : ahead.consult[m]) : k === "fees" ? (given ?? ahead).fees[m] : ahead.cost(k))
      : dataset === "mis_actual" ? u.actual[k][m]
      : dataset === "mis_aop" ? u.aop[k][m]
      : dataset === "mis_py" ? u.prior?.[k][m] ?? 0
      : le!(u, k, m);
    for (const m of months) {
      if (m < 0 || m > 11) continue;
      const sales = amount("sales", m), consult = amount("consult", m), dept = deptFor(dataset, m, cost);
      const fresh = newly ? newly[m] : sales * u.newShare, yld = given?.yield ?? u.yield;
      out.NEW += fresh;
      out.RENEWAL += sales - fresh;
      out.CONSULT += consult;
      out.FEES += amount("fees", m);
      out.PREMIUM += yld > 0 ? (sales + consult) / yld : 0;
      // What departments have approved for this vertical: its own, and its part of what is shared. Next year that
      // part is final here, and in the plan already once the cost is frozen; this year scopedValues moves it.
      const part = !plan || !dept ? null : given && books.nextFixed ? { mid: 0, support: 0 } : deptOf(dataset, m, cost, u.id ?? "")!;
      const floor: Record<string, number> = dept ? { [DEPT_DIRECT_LEAF]: (u.id && dept.directByBu[u.id]) || 0, [DEPT_MID_LEAF]: part?.mid ?? dept.mid * u.share, [DEPT_COMMON_LEAF]: part?.support ?? dept.common * (dept.commonSplit ? held(u) : u.share) } : {};
      const approved: Record<string, number> = dept ? { [DEPT_DIRECT_LEAF]: dept.direct, [DEPT_MID_LEAF]: dept.mid, [DEPT_COMMON_LEAF]: dept.common } : {};
      for (const k of COST_KINDS) {
        const heads = HEADS[k], sheet = k === "other" ? frozenOf(dataset, m, u, books) : undefined;
        if (sheet) { for (const code of heads) keep(code, sheet[LEAF_OF[code]]); continue; }
        const pays = k === "pay" && !plan ? enteredPay(dataset, m, u, amount(k, m), cost, books) : undefined;
        if (pays) { for (const [code, v] of pays) keep(code, v); continue; }
        if (!plan) { fit(amount(k, m), weights(cost, heads, false), heads.map((code) => floor[code] ?? 0)).forEach((v, i) => { out[heads[i]] += v; }); continue; }
        // Next year as entered: each part of the P&L is split over its own heads.
        for (const [bucket, entered] of Object.entries(given?.cost ?? {})) {
          const own = heads.filter((code) => costBucket(code) === bucket), pay = bucket === "direct" && k === "pay" && given!.fixed !== null;
          fit(entered[k][m], pay ? own.map((code) => (code === "FO_PAY_FIX" ? given!.fixed! : code === "FO_PAY_VR" ? 1 - given!.fixed! : 0)) : weights(cost, own, true), own.map(() => 0)).forEach((v, i) => { out[own[i]] += v; });
        }
        if (k === "pay") for (const [code, v] of teamHeads) keep(code, v);
        // What nobody has entered is estimated: Mid Office and Support heads that Finance has set count as
        // set, and approved department costs replace the estimate up to their amount. Where Finance has
        // entered Mid Office and Support, the departments' part comes on top of it. Entered payroll
        // takes the place of its estimate. Front Office cost is each vertical's own.
        const parts = fit(amount(k, m), weights(cost, heads, false), heads.map(() => 0));
        heads.forEach((code, i) => {
          if (given?.cost[costBucket(code)!]) { if (code !== DEPT_DIRECT_LEAF) out[code] += floor[code] ?? 0; return; }
          if (team[GROUP_OF[code]]) return;
          const set = costBucket(code) === "direct" ? undefined : cost?.plan?.[code], est = set == null ? parts[i] : ((earned / 12) * set) / 100;
          out[code] += (floor[code] ?? 0) + Math.max(0, est - (approved[code] ?? 0) * u.share);
        });
      }
    }
  }
  return { all: out, kept };
}

/** P&L heads of the company over the given months (0 = April). */
export function getHeadValues(dataset: Dataset, months: number[], cost?: CostOverride): Vals {
  return booked(dataset, months, cost, booksOf(dataset, cost)?.units ?? []).all;
}

/** What the whole company has booked, kept while the verticals of one page each take their part of it. */
const POOLS = new WeakMap<object, Map<string, Booked>>();
function poolOf(dataset: Dataset, months: number[], cost: CostOverride, units: UnitBook[]): Booked {
  const key = `${dataset}|${months.join()}`, kept = POOLS.get(cost) ?? new Map<string, Booked>();
  if (!kept.has(key)) kept.set(key, booked(dataset, months, cost, units));
  POOLS.set(cost, kept);
  return kept.get(key)!;
}

/**
 * P&L heads of the company, or of the verticals in `buIds`. A vertical shows what was
 * booked to it. Once the cost drivers are switched on, Mid Office and Support are pooled
 * and shared by them instead, except what Finance has frozen or entered as payroll: that is shared already.
 * The verticals always add back to the company. Without `buIds`, a reader of some verticals gets those together.
 */
export function scopedValues(dataset: Dataset, months: number[], cost: CostOverride | undefined, buIds?: string[]): Vals {
  const books = booksOf(dataset, cost);
  buIds ??= books?.mine;
  if (!buIds || !books) return getHeadValues(dataset, months, cost);
  const units = books.units.filter((u) => u.id !== null && buIds.includes(u.id)), { all: out, kept } = booked(dataset, months, cost, units);
  const share = units.reduce((t, u) => t + u.share, 0), mine = (split: Record<string, number>) => buIds.reduce((t, id) => t + (split[id] ?? 0), 0);
  // One year is compared on one basis: this year's drivers also apply to its AOP
  // and to last year, so a variance is a change in cost and not in method. Next year's
  // cost stays with the verticals it was frozen for.
  // A Business Head or Managing Director does not receive the company pool, only what the server worked out for them.
  // Without that it is taken from what was booked to their verticals.
  const plan = dataset === "aop_plan", splits = plan && books.nextFixed ? undefined : cost?.splits?.[plan ? "aop" : "mis"], given: Record<string, number> = {};
  if (!books.whole) for (const id of buIds) for (const [leaf, by] of Object.entries(cost?.allocated?.[dataset]?.[id] ?? {})) given[leaf] = months.reduce((t, m) => t + (by[m] ?? 0), given[leaf] ?? 0);
  Object.assign(out, given);
  if (splits?.mid || splits?.support) {
    const pool = books.whole ? poolOf(dataset, months, cost!, books.units) : null;
    for (const leaf of COST_LEAVES) {
      const bucket = costBucket(leaf), split = bucket === "mid" || bucket === "support" ? splits[bucket]?.[costPart(leaf)] : undefined;
      if (!split || leaf in given) continue;
      out[leaf] = kept[leaf] + (pool ? pool.all[leaf] - pool.kept[leaf] : share > 0 ? (out[leaf] - kept[leaf]) / share : 0) * mine(split);
    }
  }
  // A fixed percentage rule moves the approved common cost to the verticals it names. Next year it is there already,
  // unless the drivers have just shared it with the rest of Support. A part given by the server has it too.
  const held = sumOf(units.map(commonIn(books)));
  if (!(DEPT_COMMON_LEAF in given)) for (const m of months) {
    const d = deptFor(dataset, m, cost);
    if (d?.commonSplit && (!plan || splits?.support?.other)) out[DEPT_COMMON_LEAF] += d.common * (mine(d.commonSplit) - (splits?.support?.other ? mine(splits.support.other) : held));
  }
  return out;
}

/** Every vertical's revenue in the AOP, which shared cost can go by: for the AOP in hand as its P&L shows it, and for MIS
 *  in the AOP of its own year. For a reader of the whole company. */
export function aopRevenue({ books, ahead }: CostOverride): Partial<Record<Purpose, Record<string, number>>> {
  const of = (dataset: Dataset) => Object.fromEntries((booksOf(dataset, { books, ahead })?.units ?? []).flatMap((u) => { if (!u.id) return []; const v = scopedValues(dataset, ALL_MONTHS, { books, ahead }, [u.id]); return [[u.id, Math.max(0, v.NEW + v.RENEWAL + v.CONSULT)]]; })) as Record<string, number>;
  const aop = of("aop_plan"), mis = of("mis_aop");
  return { aop, mis: sumOf(Object.values(mis)) > 0 ? mis : aop };
}

/** The dataset and months that a cost profile is edited on. */
export function profileBasis(profile: CostProfile, cost?: CostOverride): { dataset: Dataset; months: number[] } {
  return profile === "plan" ? { dataset: "aop_plan", months: ALL_MONTHS } : { dataset: "mis_actual", months: closedMonths(cost) };
}
/** Company revenue of a cost profile, in rupees: what its percentages are taken of. */
export function profileRevenue(profile: CostProfile, cost?: CostOverride): number {
  const { dataset, months } = profileBasis(profile, cost), v = getHeadValues(dataset, months, cost);
  return v.NEW + v.RENEWAL + v.CONSULT;
}
/** Until next year's AOP is approved, what the verticals and Finance have not entered is estimated. */
export const planIsEstimate = (cost?: CostOverride) => !booksOf("aop_plan", cost)?.nextApproved;
/** The year of the AOP in hand, and the one it is measured against. */
export const planYears = (cost?: CostOverride) => ({ fy: booksOf("aop_plan", cost)?.nextFy ?? "", basis: booksOf("aop_plan", cost)?.fy ?? "" });
/** What next year's figures rest on, for the note under a title. */
export function planSource(cost: CostOverride | undefined): string {
  const books = booksOf("aop_plan", cost), units = books?.units.filter((u) => u.id !== null) ?? [], saved = units.filter((u) => u.next);
  if (books?.nextApproved) return "Approved AOP";
  const estimate = `the ${books?.fy} Latest Estimate plus ${Math.round((PLAN_GROWTH - 1) * 100)}%`;
  const pay = hasPay("aop_plan", cost) ? ". Payroll is as entered by Finance" : "";
  if (!saved.length) return `Management estimate: ${estimate}${pay}`;
  const who = !books!.whole && units.length < 2 ? "The saved plan" : saved.length === units.length ? `The saved plans of ${books!.whole ? "every vertical" : "all your verticals"}` : `The saved plans of ${saved.length} of ${units.length} verticals`;
  return saved.length < units.length || saved.some((u) => !u.next!.cost.direct || !u.next!.cost.mid) ? `${who}. What has not been entered is ${estimate}${pay}` : `${who}, not yet approved`;
}

/** The percentage of revenue for every cost head, before Finance sets its own. */
export function defaultCostPct(): Record<string, number> {
  return Object.fromEntries(COST_LEAVES.map((c) => [c, PCT[c] ?? 0]));
}
