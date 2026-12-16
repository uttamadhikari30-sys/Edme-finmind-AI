import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { fetchAll } from "@/lib/supabase/fetch-all";
import PageHeader from "@/components/ui/page-header";
import PLStatementClient from "@/components/pl/pl-statement-client";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import { loadCostConfig } from "@/lib/pl/cost-config";

export const dynamic = "force-dynamic";

export default async function PLPage() {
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
  const cost = await loadCostConfig(supabase, orgId);

  let scopeBuId: string | null = null;
  if (role === "bh" && user) {
    const { data: myBu } = await supabase
      .from("business_units")
      .select("id")
      .eq("org_id", orgId)
      .eq("manager_user_id", user.id)
      .maybeSingle();
    scopeBuId = (myBu as any)?.id ?? null;
  }

  // All periods + accounts
  const [{ data: periods }, { data: accounts }, { data: bus }, { data: companiesList }] = await Promise.all([
    supabase
      .from("fiscal_periods")
      .select("id, period_label, start_date, end_date, status")
      .eq("org_id", orgId)
      .order("start_date"),
    supabase
      .from("chart_of_accounts")
      .select("id, account_code, account_name, account_type")
      .eq("org_id", orgId)
      .order("account_code"),
    supabase
      .from("business_units")
      .select("id, code, name, company_id")
      .eq("org_id", orgId)
      .order("code"),
    supabase
      .from("companies")
      .select("id, name, short_code, is_active, sort_order")
      .eq("org_id", orgId)
      .eq("is_active", true)
      .order("sort_order"),
  ]);

  // All posted JE lines (paged — Supabase caps a single request at 1000 rows)
  const lines = await fetchAll((from, to) =>
    supabase
      .from("journal_entry_lines")
      .select(`
        id, debit_amount, credit_amount, business_unit_id,
        chart_of_accounts!inner(id, account_code, account_name, account_type),
        journal_entries!inner(period_id, status, org_id)
      `)
      .eq("journal_entries.status", "posted")
      .eq("journal_entries.org_id", orgId)
      .order("id", { ascending: true })
      .range(from, to)
  );

  // Pre-aggregate: per account → per period → net amount
  type AmountByPeriod = Record<string, Record<string, number>>;
  const byAccount: AmountByPeriod = {};
  (lines ?? []).forEach((row: any) => {
    if (scopeBuId && row.business_unit_id !== scopeBuId) return;
    const acct = row.chart_of_accounts;
    const periodId = row.journal_entries.period_id;
    const dr = Number(row.debit_amount);
    const cr = Number(row.credit_amount);
    const net = acct.account_type === "revenue" ? cr - dr : dr - cr;
    byAccount[acct.id] = byAccount[acct.id] ?? {};
    byAccount[acct.id][periodId] = (byAccount[acct.id][periodId] ?? 0) + net;
  });

  // Per-vertical share of company revenue — lets the P&L Head view show a
  // selected vertical's slice (e.g. Retail, Kunal Khanna) of the company figures.
  const revByBu: Record<string, number> = {};
  let totalRevForShare = 0;
  (lines ?? []).forEach((row: any) => {
    if (row.chart_of_accounts.account_type !== "revenue") return;
    const net = Number(row.credit_amount) - Number(row.debit_amount);
    totalRevForShare += net;
    if (row.business_unit_id) revByBu[row.business_unit_id] = (revByBu[row.business_unit_id] ?? 0) + net;
  });
  const buShares: Record<string, number> = {};
  if (totalRevForShare > 0) {
    for (const [bu, v] of Object.entries(revByBu)) buShares[bu] = v / totalRevForShare;
  }

  // Budget lines (AOP) — to compare against
  const { data: budgets } = await supabase
    .from("budgets")
    .select("id")
    .eq("org_id", orgId)
    .order("created_at", { ascending: false })
    .limit(1);

  let budgetByAccount: AmountByPeriod = {};
  if (budgets?.[0]) {
    const budgetLines = await fetchAll((from, to) => {
      let blQuery = supabase
        .from("budget_lines")
        .select("id, account_id, period_id, amount, business_unit_id")
        .eq("budget_id", budgets[0].id);
      if (scopeBuId) blQuery = blQuery.eq("business_unit_id", scopeBuId);
      return blQuery.order("id", { ascending: true }).range(from, to);
    });
    (budgetLines ?? []).forEach((bl: any) => {
      budgetByAccount[bl.account_id] = budgetByAccount[bl.account_id] ?? {};
      budgetByAccount[bl.account_id][bl.period_id] =
        (budgetByAccount[bl.account_id][bl.period_id] ?? 0) + Number(bl.amount);
    });
  }

  return (
    <>
      <PageHeader
        title="Profit & Loss Statement"
        subtitle={
          scopeBuId
            ? "Your vertical's P&L — Actual vs AOP, Prior Year, LE & Variance"
            : "Detailed P&L with Actual vs AOP, Prior Year, LE & Variance"
        }
      />
      <PLStatementClient
        periods={periods ?? []}
        bus={bus ?? []}
        companies={(companiesList as any[]) ?? []}
        buShares={buShares}
        lockedBuId={scopeBuId}
        cost={cost}
      />
      <div className="mt-4">
        <AIInsightsCard
          page="pl"
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            posted_accounts: Object.keys(byAccount).length,
            budget_accounts: Object.keys(budgetByAccount).length,
            verticals: bus?.length ?? 0,
            note: "P&L for an Indian general insurance broker. Suggest where to compress overhead, which accounts to investigate, and how the cost mix compares to industry peers.",
          }}
        />
      </div>
    </>
  );
}
