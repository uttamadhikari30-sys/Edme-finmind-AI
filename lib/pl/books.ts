/** The ledger and the AOP, month by month for each vertical, in the shape the P&L
 *  statements need. Read by the same loader as the dashboard, so both show one figure. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { isOf, ofUnits, type Only } from "@/lib/supabase/rows";
import { loadLines } from "@/lib/dashboard-year";
import { loadVerticalShares } from "@/lib/pl/shares";
import { fyFor, parseSheet } from "@/lib/dept-costs/model";
import { monthIndex } from "@/lib/month-list";
import { monthNames, yearBeside } from "@/lib/aop/plan-year";
import type { MonthSplit } from "@/lib/aop/month-split";
import { add, renewalMonths } from "@/lib/aop/months";
import { loadPlanned, nowOf, phasePlan, type Bucket } from "@/lib/aop/phasing";
import { isOverhead, isOwn } from "@/lib/aop/plan-costs";
import { KINDS, kindOf, type CostKind, type Kind, type Pay } from "./kinds";
import type { PayCost, SheetCost } from "./month-cost";
import type { Category } from "@/lib/allocation/model";

export { KINDS, kindOf };
export type { CostKind, Kind };
/** Twelve amounts of each kind, April first, in rupees. */
export type Amounts = Record<Kind, number[]>;

/** A vertical's saved plan for next year, by month (lib/aop/phasing.ts). */
export type NextYear = {
  revenue: number[];
  /** The part of revenue that is new business. */
  fresh: number[];
  /** Distribution fees, which come off it. They are not in `cost`. */
  fees: number[];
  /** The part of its own cost that is new hiring, and renewals without a due date of their own. */
  joiners: number[]; undated: number;
  /** Brokerage as a fraction of premium, and fixed pay of its payroll. */
  yield: number; fixed: number | null;
  /** Its own cost, Mid Office and Support, without the payroll Finance entered (`team`). One that nobody has entered yet is missing. */
  cost: Partial<Record<Bucket, Record<CostKind, number[]>>>;
};
export type UnitBook = {
  /** null: posted without a vertical. */
  id: string | null;
  actual: Amounts;
  aop: Amounts;
  /** Revenue the Business Head entered for a month still open. */
  typed?: (number | null)[];
  /** Last year's ledger and next year's plan, where there are any. */
  prior?: Amounts;
  next?: NextYear;
  /** Distribution fees of the year after, as a part of revenue: for a Retail vertical once the Rule Engine has a rate. */
  feeRate?: number;
  /** The department sheets by month: its own cost, and its part of what is shared. A frozen month is also in
   *  `actual` or `prior`; one that is not frozen is here for Finance only. */
  sheet?: Partial<Record<"actual" | "prior", (SheetCost | undefined)[]>>;
  /** Payroll as entered: by month once it is frozen, and what this year's payroll AOP in MIS is made of (for the year). */
  pay?: { actual?: (PayCost | undefined)[]; prior?: (PayCost | undefined)[]; aop?: PayCost };
  /** Next year's payroll as entered, for the year: its own team, and once the AOP's shared cost is frozen its part of the other teams. */
  team?: Partial<PayCost>;
  /** Fraction of company revenue. */
  share: number;
  /** From the policy register: New as a fraction of brokerage, and brokerage as a fraction of premium. */
  newShare: number;
  yield: number;
  /** What its policies earn by the month they are due for renewal, and its new business of the last twelve months by the
   *  month it began, April first. Missing where it has none. */
  renews?: number[]; sells?: number[];
};
export type Books = {
  fy: string;
  months: string[];
  /** Months that have ended and are posted. */
  done: number;
  /** Months not complete that already have postings: the one under way, or one whose books are still being entered. */
  partial: number[];
  /** Months signed off in Month Close. */
  closed: number[];
  /** Months whose non payroll cost Finance has frozen, and those whose payroll is. The others have the ledger's. */
  frozen: number[]; payroll: number[];
  units: UnitBook[];
  /** The year after `fy`, which `next` of a vertical is for. */
  nextFy: string;
  /** The percentages its new business falls by. */
  split?: MonthSplit;
  /** Its AOP is approved: a vertical without a plan has none, and nothing is estimated. */
  nextApproved: boolean;
  /** Its Mid Office and Support cost is frozen. The plans then hold their part of the departments' shared cost. */
  nextFixed: boolean;
  /** How that shared cost was split when it was frozen, for a reader of the whole company. A rule changed later does not move it. */
  nextShared?: Partial<Record<Category, Record<string, number>>>;
  /** Next year's payroll of Mid Office, Support and Management as entered, for a reader of the whole company. Missing while
   *  no payroll is entered for that year: until then it is estimated. */
  team?: Omit<PayCost, "direct">;
  /** False for a Business Head or Managing Director, who receives their own verticals only: those in `mine`. */
  whole: boolean;
  mine?: string[];
};

/** Used only for a vertical that has no policy in the register. */
export const NO_POLICIES = { newShare: 36 / 88, yield: 0.152 };

const DAY = 86400000;
const zeros = (): number[] => Array(12).fill(0);
const blank = (): Amounts => Object.fromEntries(KINDS.map((k) => [k, zeros()])) as Amounts;
const noCost = (): Record<CostKind, number[]> => ({ pay: zeros(), travel: zeros(), other: zeros() });
export const sumOf = (a: number[]) => a.reduce((t, v) => t + v, 0);

/** The policies of the last twelve months. `more` adds columns. */
export function loadRegister(supabase: SupabaseClient, orgId: string, only?: Only, more = ""): Promise<any[]> {
  const since = new Date(Date.now() - 365 * DAY).toISOString().slice(0, 10);
  return fetchAll<any>((a, b) => {
    const q = supabase.from("policy_register").select(`id, business_unit_id, client_id, product_line_id, inception_date, expiry_date, renewal_status, business_type, brokerage_amt, premium${more}` as "*").eq("org_id", orgId).or(`inception_date.gte.${since},inception_date.is.null`);
    return ofUnits(q, only).order("id", { ascending: true }).range(a, b);
  });
}

/** Each vertical's fraction of the company's revenue in the ledger: this year's, or last year's until
 *  there is some. The rule of fn_vertical_shares, for a reader of the whole ledger. */
function sharesIn(now: any[], before: any[]): Record<string, number> {
  const add = (rows: any[]) => { const t = new Map<string | null, number>(); for (const r of rows) if (r.chart_of_accounts.account_type === "revenue") t.set(r.business_unit_id, (t.get(r.business_unit_id) ?? 0) + (Number(r.credit_amount) || 0) - (Number(r.debit_amount) || 0)); return t; };
  const this_ = add(now), by = [...this_.values()].some((v) => v) ? this_ : add(before), all = sumOf([...by.values()]);
  return all > 0 ? Object.fromEntries([...by].filter(([id]) => id).map(([id, v]) => [id!, v / all])) : {};
}

/** The books of a year (`fy`, the current one when left out) and the plan of the year after it. Pass
 *  `only` for a Business Head or Managing Director: nothing about another vertical is read. `asker` is the person
 *  asking, when `supabase` reads the whole company for them on the server. */
export async function loadBooks(supabase: SupabaseClient, orgId: string, only?: Only, fy = fyFor(0), asker?: SupabaseClient): Promise<Books> {
  const nextFy = yearBeside(fy, 1);
  const [l, given, planned, version, policies] = await Promise.all([
    loadLines(supabase, orgId, only, { before: true, fy, asker }),
    asker ? null : loadVerticalShares(supabase),
    loadPlanned(supabase, orgId, nextFy, only, false, !!asker),
    supabase.from("aop_versions").select("status").eq("org_id", orgId).eq("fiscal_year", nextFy).maybeSingle(),
    loadRegister(supabase, orgId, only),
  ]);

  if (version.error) throw version.error;
  const nextApproved = (version.data as any)?.status === "approved", nextFixed = planned.fixed, shares = given ?? sharesIn(l.ledger, l.priorLedger);

  const register = new Map<string, { brokerage: number; premium: number; fresh: number; tagged: number }>(), renews = renewalMonths(policies);
  const sells = renewalMonths(policies.filter((p) => p.business_type === "new").map(({ business_unit_id, brokerage_amt, inception_date }) => ({ business_unit_id, brokerage_amt, inception_date }))); // by the month they began
  for (const p of policies) {
    if (!p.business_unit_id) continue;
    const r = register.get(p.business_unit_id) ?? { brokerage: 0, premium: 0, fresh: 0, tagged: 0 }, v = Number(p.brokerage_amt) || 0;
    r.brokerage += v;
    r.premium += Number(p.premium) || 0;
    if (p.business_type === "new") r.fresh += v;
    if (p.business_type === "new" || p.business_type === "renewal") r.tagged += v;
    register.set(p.business_unit_id, r);
  }

  const units = new Map<string | null, UnitBook>();
  const unit = (id: string | null) => {
    if (!units.has(id)) {
      const r = id ? register.get(id) : undefined;
      units.set(id, {
        id, actual: blank(), aop: blank(), share: id ? shares[id] ?? 0 : 0,
        newShare: r && r.tagged > 0 ? r.fresh / r.tagged : NO_POLICIES.newShare,
        yield: r && r.brokerage > 0 && r.premium > 0 ? r.brokerage / r.premium : NO_POLICIES.yield,
        renews: id ? renews.get(id) : undefined, sells: id ? sells.get(id) : undefined,
        feeRate: id && l.fees.units.has(id) ? (l.fees.rate(nextFy) ?? 0) / 100 || undefined : undefined,
      });
    }
    return units.get(id)!;
  };
  const monthOf = (year: { id: string; start_date: string }[]) => new Map(year.map((p) => [p.id, monthIndex(p.start_date)]));
  const post = (rows: any[], at: Map<string, number>, into: "actual" | "prior") => {
    for (const r of rows) {
      const i = at.get(r.journal_entries.period_id), k = kindOf(r.chart_of_accounts.account_name, r.chart_of_accounts.account_type);
      if (i === undefined || !k) continue;
      const net = (Number(r.credit_amount) || 0) - (Number(r.debit_amount) || 0);
      (unit(r.business_unit_id)[into] ??= blank())[k][i] += r.chart_of_accounts.account_type === "revenue" ? net : -net;
    }
  };
  const at = monthOf(l.year);
  post(l.ledger, at, "actual");
  post(l.priorLedger, monthOf(l.priorYear), "prior");
  const now = nowOf(l.plan);
  for (const r of now) { const k = kindOf(r.name, r.type); if (k) unit(r.unit).aop[k][r.month] += r.amount; }
  // The payroll Finance entered is kept apart (`team`): by itself it is not yet the vertical's plan.
  const costs = planned.costs.filter((c) => !c.pay);
  for (const p of phasePlan({ ...planned, costs }, policies, now)) {
    const mine = costs.filter((c) => c.business_unit_id === p.id && c.amount), cost: NextYear["cost"] = {};
    // A department's charge alone is not yet the vertical's own cost.
    const shared = nextFixed || mine.some(isOverhead), entered: Record<Bucket, boolean> = { direct: nextApproved || mine.some((c) => isOwn(c) && !c.dept), mid: shared, support: shared };
    for (const b of Object.keys(entered) as Bucket[]) {
      if (!entered[b]) continue;
      const by = noCost();
      for (const c of p.cost) if (c.bucket === b && !c.fee) c.m.forEach((v, i) => { by[(kindOf(c.account.name, "expense") ?? "other") as CostKind][i] += v; });
      cost[b] = by;
    }
    const paid = p.cost.filter((c) => c.fee), { feeRate = 0 } = unit(p.id), fees = paid.length ? paid.reduce((t, c) => add(t, c.m), zeros()) : p.revenue.map((v) => v * feeRate);
    if (p.revenue.some((v) => v) || nextApproved) unit(p.id).next = { revenue: p.revenue, fresh: p.fresh, fees, joiners: p.joiners, undated: p.undated, yield: p.yield, fixed: p.fixed, cost };
  }
  const team = planned.team ?? [], sumPay = (group: string): Pay => team.reduce((t, r) => (r.group === group ? { fixed: t.fixed + r.fixed, variable: t.variable + r.variable } : t), { fixed: 0, variable: 0 });
  for (const t of team) if (t.group === "direct" && t.unit) (unit(t.unit).team ??= {}).direct = { fixed: t.fixed, variable: t.variable };
  for (const c of planned.costs) if (c.pay && c.pay !== "direct") (unit(c.business_unit_id).team ??= {})[c.pay] = { fixed: c.ctc_fixed, variable: c.ctc_variable };
  // In an approved AOP a vertical with payroll alone is planned as well.
  if (nextApproved) for (const u of units.values()) if (u.team && !u.next) u.next = { revenue: zeros(), fresh: zeros(), fees: zeros(), joiners: zeros(), undated: 0, yield: 0, fixed: null, cost: { direct: noCost(), mid: noCost(), support: noCost() } };
  for (const e of l.entered) {
    const p = l.year.find((x) => x.period_label === e.month);
    if (p) (unit(e.unit).typed ??= Array(12).fill(null))[at.get(p.id)!] = e.revenue;
  }
  const before = yearBeside(fy, -1);
  for (const c of l.cost) {
    const s = parseSheet(c.key), into = s.fy === l.fy ? "actual" : s.fy === before ? "prior" : null;
    if (!into || !(units.has(c.unit) || c.direct || c.mid || c.support)) continue;
    if (c.pay) {
      const pay = (unit(c.unit).pay ??= {});
      if (s.month) (pay[into] ??= Array(12).fill(undefined))[s.month - 1] = c.pay;
      else if (into === "actual") pay.aop = c.pay;
    } else ((unit(c.unit).sheet ??= {})[into] ??= Array(12).fill(undefined))[s.month - 1] = { direct: c.direct, mid: c.mid, support: c.support, frozen: c.frozen };
  }

  const kept = (category: string) => { const rows = costs.filter((c) => c.shared && c.category === category), all = sumOf(rows.map((c) => c.amount)); return all > 0 ? Object.fromEntries(rows.map((c) => [c.business_unit_id, c.amount / all])) : undefined; };
  // A vertical without any revenue, cost or plan yet has a book too: its part of shared cost can go by drivers that it has figures for.
  for (const id of planned.units ?? []) if (isOf(only, id)) unit(id);
  const list = [...units.values()];
  const partial = l.year.filter((p) => !l.endedIds.has(p.id)).map((p) => at.get(p.id)!).filter((m) => list.some((u) => KINDS.some((k) => u.actual[k][m])));
  return {
    fy: l.fy,
    months: monthNames(l.fy),
    done: l.endedIds.size,
    partial,
    closed: l.year.filter((p) => p.status === "closed").map((p) => at.get(p.id)!),
    frozen: l.frozen.map((p) => at.get(p.id)!), payroll: l.payroll.map((p) => at.get(p.id)!),
    units: list,
    nextFy, split: planned.split, nextApproved, nextFixed, nextShared: nextFixed && !only ? { mid: kept("mid_office"), support: kept("back_office") } : undefined,
    team: !only && team.length ? { mid: sumPay("mid"), support: sumPay("support"), mgmt: sumPay("mgmt") } : undefined,
    whole: !only, mine: only && [only].flat(),
  };
}
