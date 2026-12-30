/**
 * Plan against actual, worked out in one place.
 *
 * Every page that compares the ledger with the AOP reads from here, so they always
 * agree. "To date" means the months of this year that have ended and are posted, for the
 * actual and for the AOP alike: a part-year actual is never measured against a full-year AOP.
 */
import { fetchAll } from "@/lib/supabase/fetch-all";
import { postedIn, postedMonths, yearToDate } from "@/lib/periods";
import { fyFor } from "@/lib/dept-costs/model";

export type Perf = {
  /** Posted to the ledger, months to date. */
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
    supabase.from("budgets").select("id").eq("org_id", orgId).eq("fiscal_year", fy).order("created_at", { ascending: false }).limit(1),
  ]);
  if (periodsQ.error) throw periodsQ.error;
  if (budgetQ.error) throw budgetQ.error;
  const all = (periodsQ.data as any[]) ?? [], past = yearToDate(all, undefined, undefined, fy).ended;
  const budgetId = budgetQ.data?.[0]?.id as string | undefined;

  const [lines, plan] = await Promise.all([
    past.length
      ? fetchAll<any>((a, b) =>
          supabase
            .from("journal_entry_lines")
            .select("id, debit_amount, credit_amount, business_unit_id, chart_of_accounts!inner(account_code, account_name, account_type), journal_entries!inner(status, org_id, period_id)")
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
  ]);

  const { ended, endedIds, label, waiting } = yearToDate(all, undefined, posted ?? postedIn(lines), fy), ledger = lines.filter((r) => endedIds.has(r.journal_entries.period_id));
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
    if (!accounts.has(c.account_code)) accounts.set(c.account_code, { code: c.account_code, name: c.account_name, type: c.account_type, actual: 0, aop: 0 });
    return accounts.get(c.account_code)!;
  };

  for (const r of ledger) {
    const dr = Number(r.debit_amount) || 0, cr = Number(r.credit_amount) || 0, c = r.chart_of_accounts;
    debits += dr;
    credits += cr;
    if (c.account_type === "revenue") {
      each(r.business_unit_id, (p) => { p.revenue += cr - dr; });
      account(c).actual += cr - dr;
    } else if (c.account_type === "expense") {
      each(r.business_unit_id, (p) => { p.expense += dr - cr; });
      account(c).actual += dr - cr;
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
  return {
    fy,
    label,
    months: ended.length,
    /** Months that have ended and are not posted yet, such as "Dec 2026". */
    waiting: waiting.map((p) => p.period_label as string),
    of: (buId: string) => byBu.get(buId) ?? zero(),
    company,
    accounts: [...accounts.values()].sort((a, b) => a.code.localeCompare(b.code)),
    /** Posted without a vertical. */
    unallocated: { revenue: company.revenue - sum("revenue"), expense: company.expense - sum("expense") },
    ledger: { debits, credits },
  };
}
