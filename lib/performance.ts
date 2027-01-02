/**
 * Plan against actual, worked out in one place.
 *
 * Every page that compares the ledger with the AOP reads from here, so they always
 * agree. "To date" means the months of this year that have ended and are posted, for the
 * actual and for the AOP alike: a part-year actual is never measured against a full-year AOP.
 * In a month that Finance has frozen, cost is as it was entered: on the department sheets and on Payroll Cost.
 * Distribution fees of Retail are in cost (lib/pl/fees.ts).
 */
import { fetchAll } from "@/lib/supabase/fetch-all";
import { postedMonths, yearToDate } from "@/lib/periods";
import { fyFor } from "@/lib/dept-costs/model";
import { feesInLedger, feesInPlan, loadFees } from "@/lib/pl/fees";
import { FEES, kindOf } from "@/lib/pl/kinds";
import { accountName, costIn, FROZEN_KINDS, frozenIn, groupedIn, loadMonthCost, withFrozen } from "@/lib/pl/month-cost";

export type Perf = {
  /** Months to date. */
  revenue: number;
  expense: number;
  /** AOP for the same months. */
  revAOP: number;
  expAOP: number;
  /** AOP for the full year. */
  fyRevAOP: number;
  fyExpAOP: number;
};
export type AccountPerf = { code: string; name: string; type: "revenue" | "expense"; actual: number; aop: number };

const zero = (): Perf => ({ revenue: 0, expense: 0, revAOP: 0, expAOP: 0, fyRevAOP: 0, fyExpAOP: 0 });

/** `fy` asks for another year than the current one. */
export async function loadPerformance(supabase: any, orgId: string, fy = fyFor(0)) {
  const [periodsQ, posted, budgetQ] = await Promise.all([
    supabase.from("fiscal_periods").select("id, period_label, start_date, end_date, status").eq("org_id", orgId),
    postedMonths(supabase),
    supabase.from("budgets").select("id, source").eq("org_id", orgId).eq("fiscal_year", fy).order("created_at", { ascending: false }).limit(1),
  ]);
  if (periodsQ.error) throw periodsQ.error;
  if (budgetQ.error) throw budgetQ.error;
  const all = (periodsQ.data as any[]) ?? [], past = yearToDate(all, undefined, undefined, fy).ended;
  const budgetId = budgetQ.data?.[0]?.id as string | undefined;

  const [lines, budget, cost, fees] = await Promise.all([
    past.length
      ? fetchAll<any>((a, b) =>
          supabase
            .from("journal_entry_lines")
            .select("id, debit_amount, credit_amount, business_unit_id, chart_of_accounts!inner(account_code, account_name, account_type), journal_entries!inner(status, org_id, period_id, created_by)")
            .eq("journal_entries.status", "posted")
            .eq("journal_entries.org_id", orgId)
            .in("journal_entries.period_id", past.map((p) => p.id))
            .order("id", { ascending: true })
            .range(a, b)
        )
      : [],
    budgetId
      ? fetchAll<any>((a, b) =>
          supabase
            .from("budget_lines")
            .select("id, amount, business_unit_id, period_id, chart_of_accounts!inner(account_code, account_name, account_type)")
            .eq("budget_id", budgetId)
            .order("id", { ascending: true })
            .range(a, b)
        )
      : [],
    loadMonthCost(supabase),
    loadFees(supabase, orgId),
  ]);

  const { year, ended, endedIds, label, waiting } = yearToDate(all, undefined, posted, fy), ledger = lines.filter((r) => endedIds.has(r.journal_entries.period_id));
  const plan = feesInPlan(budget, fees, fy, !budgetQ.data?.[0]?.source), actual = withFrozen(ledger, ended, cost), counted = feesInLedger(actual, fees, fy);
  const grouped = groupedIn(year, cost);
  const byBu = new Map<string, Perf>();
  const company = zero();
  const accounts = new Map<string, AccountPerf>();
  let debits = 0, credits = 0;
  const each = (buId: string | null, fn: (p: Perf) => void) => {
    fn(company);
    if (!buId) return;
    if (!byBu.has(buId)) byBu.set(buId, zero());
    fn(byBu.get(buId)!);
  };
  const account = (c: any): AccountPerf => {
    const name = accountName(c, grouped), key = name === FEES || FROZEN_KINDS.some((k) => k.name === name) ? name : c.account_code;
    if (!accounts.has(key)) accounts.set(key, { code: c.account_code, name, type: c.account_type, actual: 0, aop: 0 });
    // The line of an entered cost stands where the first of its accounts did.
    const a = accounts.get(key)!;
    if (c.account_code && (!a.code || c.account_code < a.code)) a.code = c.account_code;
    return a;
  };

  /** Each expense account as it is posted, and what the entered cost has replaced. */
  const booked: Record<string, number> = {};
  const frozen = FROZEN_KINDS.map((k) => { const months = frozenIn(ended, cost, k.pay); return { ...k, months, ids: new Set(months.map((p) => p.id)), replaced: 0 }; });
  for (const r of ledger) {
    const dr = Number(r.debit_amount) || 0, cr = Number(r.credit_amount) || 0, c = r.chart_of_accounts;
    debits += dr;
    credits += cr;
    if (c.account_type !== "expense") continue;
    booked[c.account_code] = (booked[c.account_code] ?? 0) + dr - cr;
    for (const k of frozen) if (k.ids.has(r.journal_entries.period_id) && k.is(c)) k.replaced += dr - cr;
  }
  const months = new Map(ended.map((p) => [p.id, { label: p.period_label as string, revenue: 0, expense: 0 }]));
  for (const r of counted) {
    const net = (Number(r.credit_amount) || 0) - (Number(r.debit_amount) || 0), c = r.chart_of_accounts, m = months.get(r.journal_entries.period_id)!;
    if (c.account_type === "revenue") {
      each(r.business_unit_id, (p) => { p.revenue += net; });
      m.revenue += net;
      account(c).actual += net;
    } else if (c.account_type === "expense") {
      each(r.business_unit_id, (p) => { p.expense -= net; });
      m.expense -= net;
      account(c).actual -= net;
    }
  }
  for (const r of plan) {
    const v = Number(r.amount) || 0, toDate = endedIds.has(r.period_id), c = r.chart_of_accounts;
    if (c.account_type === "revenue") each(r.business_unit_id, (p) => { p.fyRevAOP += v; if (toDate) p.revAOP += v; });
    else if (c.account_type === "expense") each(r.business_unit_id, (p) => { p.fyExpAOP += v; if (toDate) p.expAOP += v; });
    else continue;
    if (toDate) account(c).aop += v;
  }

  const sum = (k: keyof Perf) => [...byBu.values()].reduce((t, p) => t + p[k], 0);
  /** Cost of these lines: what distribution fees are, or everything else. */
  const spent = (list: any[], isFee: boolean) => list.reduce((t, r) => (r.chart_of_accounts.account_type === "expense" && (kindOf(r.chart_of_accounts.account_name, "expense") === "fees") === isFee ? t + (Number(r.debit_amount) || 0) - (Number(r.credit_amount) || 0) : t), 0);
  return {
    fy,
    label,
    months: ended.length,
    /** Months that have ended and are not posted yet, such as "Dec 2026". */
    waiting: waiting.map((p) => p.period_label as string),
    of: (buId: string) => byBu.get(buId) ?? zero(),
    company,
    /** The months to date one by one. */
    monthly: [...months.values()],
    accounts: [...accounts.values()].sort((a, b) => a.code.localeCompare(b.code)),
    /** Posted without a vertical. */
    unallocated: { revenue: company.revenue - sum("revenue"), expense: company.expense - sum("expense") },
    ledger: { debits, credits, booked },
    /** Distribution fees to date. `added` is the part by the Rule Engine, which is not posted in the ledger, and `replaced` the sample cost that gave way to it. */
    fees: { total: spent(counted, true), added: spent(counted, true) - spent(actual, true), replaced: spent(actual, false) - spent(counted, false) },
    /** Cost that Finance has frozen: for the department sheets and for payroll, the months to date, the amount entered, and
     *  what the ledger has in its place. */
    frozen: frozen.map((k) => ({ name: k.name, pay: k.pay, months: k.months.map((p) => p.period_label as string), entered: k.months.reduce((t, p) => t + costIn(p, cost, k.pay).reduce((s, c) => s + c.direct + c.mid + c.support, 0), 0), ledger: k.replaced })),
  };
}
