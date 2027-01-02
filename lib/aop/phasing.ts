/**
 * Next year's AOP month by month, for each vertical and account. Board Review shows it by
 * month, the AOP P&L reads it, and approving the AOP writes it into MIS, so all three agree.
 * The rules are those of lib/aop/months.ts. A renewal falls in the month the client's own policies are
 * due; for a client that is not in the policy list, in the months typed for it, else as the vertical's
 * other renewals do. New business follows the percentages of Monthly Phasing, new hiring costs from
 * the joining month, and payroll of the present team is the same every month. Distribution fees
 * fall as the vertical's revenue does.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { committedBrokerage, isCommitted } from "@/lib/aop/brokerage";
import { loadMonthSplit, splitFor, type MonthSplit } from "@/lib/aop/month-split";
import { add, dueMonth, EVEN, pattern, renewalMonths, since, spread, totalOf, type Due } from "@/lib/aop/months";
import { isFee, readPlanCosts, type PlanCost } from "@/lib/aop/plan-costs";
import type { TeamPay } from "@/lib/pl/dept-cost";
import { loadPlanLines } from "@/lib/aop/plan-lines";
import { monthIndex } from "@/lib/month-list";
import { kindOf } from "@/lib/pl/kinds";
import { rowsOf, type Only } from "@/lib/supabase/rows";

/** Where a cost stands in the P&L: the vertical's own (to CM1), Mid Office (to CM2), Support (to EBITDA). */
export type Bucket = "direct" | "mid" | "support";
export type Account = { code: string; name: string; type: string };
export type PhasedCost = { bucket: Bucket; account: Account; m: number[]; /** Distribution fees, which every page takes off the revenue. */ fee?: boolean };
/** A vertical that has a saved plan. Twelve amounts each, April first, in rupees. */
export type PhasedUnit = {
  id: string; revenue: number[]; /** The part of revenue that is new business. */ fresh: number[]; cost: PhasedCost[];
  /** The part of cost that is new hiring. */ joiners: number[];
  /** Renewals of the year without a due date of their own. They fall as the vertical's other renewals do. */ undated: number;
  /** Brokerage as a fraction of premium. */ yield: number;
  /** Fraction of the payroll in its own cost that is fixed; null where it has none. */ fixed: number | null;
};
/** A saved plan as it is read from the database. */
export type Planned = { /** Every active vertical. */ units?: string[]; lines: any[]; costs: PlanCost[]; accounts: Account[]; /** The percentages new business follows. */ split?: MonthSplit; /** Mid office and support cost is frozen. */ fixed?: boolean; /** Its payroll as Finance entered it. It is among the costs as well. */ team?: TeamPay[] };
/** A policy of the last twelve months, and a line of this year's AOP (`month`: April is 0). */
export type Policy = Due & { business_unit_id: string | null; client_id: string | null; product_line_id: string | null; premium: unknown; brokerage_amt?: unknown };
export type AopNow = { unit: string | null; code: string; type: string; month: number; amount: number };

const n = (v: unknown) => Number(v) || 0;
/** The lines of an AOP in MIS (aopLines) as the calculation takes them. */
export const nowOf = (rows: any[]): (AopNow & { name: string })[] =>
  rows.map((r) => ({ unit: r.business_unit_id, code: r.chart_of_accounts.account_code, name: r.chart_of_accounts.account_name, type: r.chart_of_accounts.account_type, month: monthIndex(r.fiscal_periods.start_date), amount: n(r.amount) }));

const PAYROLL = /salar|wage|payroll|bonus|gratuity|provident|\bctc\b/i;
/** What a cost is called, and the account it belongs to by that account's name. The first match counts. */
const KINDS: [RegExp, RegExp][] = [
  [/travel|convey|hotel|lodging|air ?fare|flight|taxi|\bcabs?\b/i, /travel|convey/i],
  [PAYROLL, /salar|wage|payroll|staff|employee/i],
  [/software|licen[cs]e|cloud|server|data ?cent|internet|e-?mail|cyber|security rating|portal|system|platform|\binfra|\bapi\b|telephon|laptop|hardware|\bapp\b|automation|analytics|technolog|\bit\b/i, /tech|software/i],
  [/market|brand|advert|event|conference|sponsor|gift|entertain|promotion|public relations|media|off-?site/i, /market|advert|promotion/i],
  [/fees?\b|audit|legal|consult|professional|advis|valuation|certif|secretarial|litigation|recruit|training|retainer|subscription|research|report/i, /professional|legal|consult/i],
  [/\brent|electric|\boffice|maintenance|repair|housekeep|courier|postage|station|print|telephone|water|insurance|\bamc\b|\blease|\bhire|pantry|welfare/i, /rent|office|premises/i],
];
/** Where a department's cost goes when its name does not say. */
const USUAL: Record<string, RegExp> = { admin: KINDS[5][1], it: KINDS[2][1], marketing: KINDS[3][1], hr: KINDS[4][1], legal: KINDS[4][1], finance: KINDS[4][1], strategy: KINDS[4][1] };

/** One entry for each vertical with a saved plan line or cost. */
export function phasePlan({ lines, costs, accounts, split }: Planned, policies: Policy[], now: AopNow[]): PhasedUnit[] {
  // Distribution fees have an account of their own, which no other cost goes to.
  const costly = accounts.filter((a) => a.type === "expense"), feeAccount = costly.find((a) => kindOf(a.name, a.type) === "fees"), expense = costly.filter((a) => kindOf(a.name, a.type) !== "fees"), pay = expense.find((a) => PAYROLL.test(a.name));
  // Department cost is neither payroll nor travel: it is Administrative Cost in the P&L.
  const office = expense.filter((a) => kindOf(a.name, a.type) === "other"), other = office.length ? office : expense;

  // This year's AOP by month: revenue, and each account of cost, for the vertical and (under "") the company.
  const year = new Map<string, number[]>();
  const put = (map: Map<string, number[]>, key: string, m: number, v: number) => { if (!map.has(key)) map.set(key, Array(12).fill(0)); map.get(key)![m] += v; };
  for (const r of now) for (const u of [r.unit ?? "?", ""]) put(year, `${u}|${r.type === "revenue" ? "rev" : r.code}`, r.month, r.amount);
  const falls = (unit: string) => pattern(year.get(`${unit}|rev`), year.get("|rev"));

  // When a client's policies of one product are due; the clients not planned by name are taken together.
  const committed = lines.filter((l) => l.included !== false && isCommitted(l));
  const named = new Set(lines.filter((l) => l.client_id).map((l) => `${l.business_unit_id}|${l.client_id}|${l.product_line_id}`)), due = new Map<string, number[]>(), renewals = renewalMonths(policies);
  for (const p of policies) {
    const m = dueMonth(p), key = `${p.business_unit_id}|${p.client_id}|${p.product_line_id}`;
    if (p.business_unit_id && m !== null) put(due, named.has(key) ? key : `${p.business_unit_id}|null|${p.product_line_id}`, m, n(p.premium));
  }
  /** The line's own premium of this year, for a client that is not in the policy list. */
  const typed = (l: any) => {
    const rest = [l.est_dec, l.est_jan, l.est_feb, l.est_mar].map(n), first = n(l.ytd_actual);
    return [...(first > 0 ? spread(first, pattern(falls(l.business_unit_id).slice(0, 8), Array(8).fill(1))) : Array(8).fill(0)), ...rest];
  };

  /** The accounts a cost goes to, with the part of it for each. */
  const accountsOf = (c: PlanCost): [Account, number][] => {
    if (feeAccount && isFee(c)) return [[feeAccount, 1]];
    if (pay && (c.category === "hiring" || c.ctc_annual > 0)) return [[pay, 1]];
    const text = (c.dept ? c.dept.head ?? "" : c.shared ? "" : c.label).replace(/\b(front|mid|middle|back) ?-?office\b/gi, " "), kind = KINDS.find(([says]) => says.test(text))?.[1] ?? (c.dept && USUAL[c.dept.id]);
    const one = kind && expense.find((a) => kind.test(a.name));
    if (one) return [[one, 1]];
    // Not told by its name: as this year's AOP is made up, without payroll for a cost the vertical adds beside its hiring.
    const among = c.shared ? other : c.category === "direct" && expense.length > 1 ? expense.filter((a) => a !== pay) : expense;
    const weigh = (unit: string) => among.map((a) => Math.max(0, totalOf(year.get(`${unit}|${a.code}`) ?? [])));
    const w = [weigh(c.business_unit_id), weigh("")].find((x) => totalOf(x) > 0) ?? among.map(() => 1), t = totalOf(w);
    return among.map((a, i): [Account, number] => [a, w[i] / t]).filter(([, part]) => part > 0);
  };

  const ids = [...new Set([...committed.map((l) => l.business_unit_id), ...costs.filter((c) => c.amount).map((c) => c.business_unit_id)])].filter(Boolean) as string[];
  return ids.map((id) => {
    let renewed = Array(12).fill(0) as number[], fresh = Array(12).fill(0) as number[], joiners = Array(12).fill(0) as number[], premium = 0, undated = 0;
    for (const l of committed) {
      if (l.business_unit_id !== id) continue;
      const amount = committedBrokerage(l);
      if (l.basis === "renewal") {
        const own = [due.get(`${id}|${l.client_id}|${l.product_line_id}`), typed(l)].find((w) => w?.some((v) => v > 0));
        renewed = add(renewed, spread(amount, pattern(own, renewals.get(id), falls(id))));
        if (!own) undated += amount;
      } else fresh = add(fresh, spread(amount, pattern(splitFor(split, id), falls(id))));
      premium += n(l.planned_premium);
    }
    const revenue = add(renewed, fresh), total = totalOf(revenue), cost = new Map<string, PhasedCost>(), own = { fixed: 0, all: 0 };
    for (const c of costs) {
      if (c.business_unit_id !== id || !c.amount) continue;
      const bucket: Bucket = c.category === "mid_office" ? "mid" : c.category === "back_office" ? "support" : "direct", fee = isFee(c), by = c.category === "hiring" ? since(c.start_month ?? 1) : fee ? pattern(revenue) : EVEN;
      for (const [account, part] of accountsOf(c)) {
        const key = `${bucket}|${account.code}|${fee}`, was = cost.get(key);
        cost.set(key, { bucket, account, m: add(was?.m ?? Array(12).fill(0), spread(c.amount * part, by)), ...(fee && { fee }) });
      }
      const ctc = c.ctc_fixed + c.ctc_variable;
      if (c.category === "hiring") { joiners = add(joiners, spread(c.amount, by)); own.all += c.amount; own.fixed += c.amount * (ctc > 0 ? c.ctc_fixed / ctc : 1); }
    }
    return { id, revenue, fresh, joiners, undated, cost: [...cost.values()], yield: premium > 0 && total > 0 ? total / premium : 0, fixed: own.all > 0 ? own.fixed / own.all : null };
  });
}

/** A line of the AOP for MIS: twelve amounts, April first. Shown and saved as rupees and paise that add up to the plan. */
export type AopLine = { unit: string | null; account: string; m: number[] };
export function misLines(units: PhasedUnit[], accounts: Account[]): AopLine[] {
  const income = accounts.find((a) => a.type === "revenue"), out = new Map<string, AopLine>();
  const put = (unit: string, account: string, m: number[]) => { const k = `${unit}|${account}`, was = out.get(k); out.set(k, { unit, account, m: was ? add(was.m, m) : m }); };
  for (const u of units) {
    if (income && u.revenue.some((v) => v)) put(u.id, income.code, u.revenue);
    for (const c of u.cost) put(u.id, c.account.code, c.m);
  }
  return [...out.values()].map((l) => {
    const paise = l.m.map((v) => Math.round(v * 100)), most = paise.indexOf(Math.max(...paise));
    paise[most] += Math.round(totalOf(l.m) * 100) - totalOf(paise); // what rounding left over, in the largest month
    return { ...l, m: paise.map((v) => v / 100) };
  });
}

/** The saved plans of a year, of every active vertical or of some. `live` as in loadPlanCosts. */
export async function loadPlanned(supabase: SupabaseClient, orgId: string, fy: string, only?: Only, live = true, server = false): Promise<Planned> {
  const [lines, { costs, fixed, team }, split, units, accounts] = await Promise.all([
    loadPlanLines(supabase, orgId, fy, only),
    readPlanCosts(supabase, orgId, fy, only, live, server),
    loadMonthSplit(supabase, orgId, fy),
    supabase.from("business_units").select("id").eq("org_id", orgId).eq("is_active", true),
    supabase.from("chart_of_accounts").select("account_code, account_name, account_type").eq("org_id", orgId).in("account_type", ["revenue", "expense"]).order("account_code"),
  ]);
  const active = new Set(rowsOf(units).map((u) => u.id)), kept = <T extends { business_unit_id: string | null }>(l: T[]) => l.filter((x) => x.business_unit_id && active.has(x.business_unit_id));
  return { units: [...active] as string[], fixed, split, team, lines: kept(lines), costs: kept(costs), accounts: rowsOf(accounts).map((a) => ({ code: a.account_code, name: a.account_name, type: a.account_type })) };
}
