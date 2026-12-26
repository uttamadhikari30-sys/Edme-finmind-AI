import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { fetchAll } from "@/lib/supabase/fetch-all";
import PageHeader from "@/components/ui/page-header";
import MoMTrackerClient from "@/components/mom/mom-tracker-client";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import { ownVertical } from "@/lib/own-vertical";
import NoVertical from "@/components/ui/no-vertical";
import { yearToDate } from "@/lib/periods";
import { fyFor } from "@/lib/dept-costs/model";

export const dynamic = "force-dynamic";

export default async function MoMPLPage({ searchParams }: { searchParams?: { bu?: string } }) {
  await requireUser();
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: membership } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user?.id ?? "")
    .limit(1)
    .single()) as { data: { org_id: string; role: string } | null };
  if (!membership) return null;
  const orgId = membership.org_id;
  const role = membership.role;

  let scopeBuId: string | null = null;
  if (role === "bh" && user) {
    const mine = await ownVertical(supabase, orgId, user.id);
    if (!mine) return <NoVertical />;
    scopeBuId = mine.id;
  }
  const locked = !!scopeBuId;

  const { data: bus } = await supabase
    .from("business_units")
    .select("id, code, name, company_id")
    .eq("org_id", orgId)
    .order("code");
  if (!locked && bus?.some((b: any) => b.id === searchParams?.bu)) scopeBuId = searchParams!.bu!;

  const { data: allPeriods } = await supabase
    .from("fiscal_periods")
    .select("id, period_label, start_date, end_date, status")
    .eq("org_id", orgId)
    .order("start_date");
  const { year: periods, ended } = yearToDate((allPeriods as any[]) ?? []);

  const { data: monthly } = scopeBuId
    ? await supabase.rpc("fn_bu_monthly", { p_org_id: orgId, p_bu: scopeBuId })
    : await supabase.rpc("fn_monthly_pl", { p_org_id: orgId });

  // Posted JE lines for detailed table (paged past the 1000-row cap)
  const lineRows = await fetchAll((from, to) =>
    supabase
      .from("journal_entry_lines")
      .select(`
        id, debit_amount, credit_amount, business_unit_id,
        chart_of_accounts!inner(account_code, account_name, account_type),
        journal_entries!inner(period_id, status, org_id)
      `)
      .eq("journal_entries.status", "posted")
      .eq("journal_entries.org_id", orgId)
      .order("id", { ascending: true })
      .range(from, to)
  );

  type Bucket = Record<string, Record<string, number>>;
  const revenueByAccount: Bucket = {};
  const expenseByAccount: Bucket = {};
  (lineRows ?? []).forEach((row: any) => {
    if (scopeBuId && row.business_unit_id !== scopeBuId) return;
    const acct = row.chart_of_accounts;
    const periodId = row.journal_entries.period_id;
    const dr = Number(row.debit_amount);
    const cr = Number(row.credit_amount);
    if (acct.account_type === "revenue") {
      const key = `${acct.account_code}|${acct.account_name}`;
      revenueByAccount[key] = revenueByAccount[key] ?? {};
      revenueByAccount[key][periodId] = (revenueByAccount[key][periodId] ?? 0) + (cr - dr);
    } else if (acct.account_type === "expense") {
      const key = `${acct.account_code}|${acct.account_name}`;
      expenseByAccount[key] = expenseByAccount[key] ?? {};
      expenseByAccount[key][periodId] = (expenseByAccount[key][periodId] ?? 0) + (dr - cr);
    }
  });

  // AOP per account
  const { data: budgets } = await supabase
    .from("budgets")
    .select("id")
    .eq("org_id", orgId)
    .eq("fiscal_year", fyFor(0))
    .order("created_at", { ascending: false })
    .limit(1);

  const aopByAccount: Bucket = {};
  let monthlyBudget: Record<string, number> = {};
  if (budgets?.[0]) {
    const bl = await fetchAll((from, to) => {
      let blQuery = supabase
        .from("budget_lines")
        .select(`id, amount, period_id, business_unit_id, chart_of_accounts!inner(account_code, account_type)`)
        .eq("budget_id", budgets[0].id);
      if (scopeBuId) blQuery = blQuery.eq("business_unit_id", scopeBuId);
      return blQuery.order("id", { ascending: true }).range(from, to);
    });
    (bl ?? []).forEach((row: any) => {
      const code = row.chart_of_accounts.account_code;
      aopByAccount[code] = aopByAccount[code] ?? {};
      aopByAccount[code][row.period_id] = (aopByAccount[code][row.period_id] ?? 0) + Number(row.amount);
      if (row.chart_of_accounts.account_type === "revenue") {
        monthlyBudget[row.period_id] = (monthlyBudget[row.period_id] ?? 0) + Number(row.amount);
      }
    });
  }

  const { data: companiesList } = await supabase
    .from("companies")
    .select("id, name, short_code, is_active, sort_order")
    .eq("org_id", orgId)
    .eq("is_active", true)
    .order("sort_order");

  const mArr = ((monthly as any[]) ?? []).filter((m) => ended.some((p) => p.period_label === m.period_label));
  const momRev = mArr.reduce((s, m) => s + (Number(m.revenue) || 0), 0);
  const momExp = mArr.reduce((s, m) => s + (Number(m.expense) || 0), 0);
  const momNet = mArr.reduce((s, m) => s + (Number(m.net_income) || 0), 0);
  const actualMonths = mArr.filter((m) => (Number(m.revenue) || 0) > 0).length;
  const momCtx = {
    org: "Edme Insurance Brokers Limited",
    scope: scopeBuId ? "single vertical" : "company-wide",
    actual_months: actualMonths,
    ytd_revenue_lakh: +(momRev / 1e5).toFixed(1),
    ytd_expense_lakh: +(momExp / 1e5).toFixed(1),
    ytd_ebitda_lakh: +(momNet / 1e5).toFixed(1),
    ytd_margin_pct: momRev > 0 ? +((momNet / momRev) * 100).toFixed(1) : 0,
    avg_monthly_revenue_lakh: actualMonths > 0 ? +(momRev / actualMonths / 1e5).toFixed(1) : 0,
  };

  return (
    <>
      <PageHeader
        title="Month-on-Month P&L"
        subtitle={
          locked
            ? "Monthly revenue and expense trends for your vertical"
            : "Monthly revenue and expense trends for the full year"
        }
      />
      <MoMTrackerClient
        periods={periods}
        monthly={(monthly as any[]) ?? []}
        monthlyBudget={monthlyBudget}
        bus={locked ? (bus ?? []).filter((b: any) => b.id === scopeBuId) : bus ?? []}
        vertical={scopeBuId ?? ""}
        companies={(companiesList as any[]) ?? []}
        lockVertical={locked}
        revenueByAccount={revenueByAccount}
        expenseByAccount={expenseByAccount}
        aopByAccount={aopByAccount}
      />

      <div className="mt-4">
        <AIInsightsCard page="mom" density="wide" title="FINMIND Advisor" context={momCtx} />
      </div>
    </>
  );
}
