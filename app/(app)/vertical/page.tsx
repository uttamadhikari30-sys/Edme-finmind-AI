import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { fetchAll } from "@/lib/supabase/fetch-all";
import PageHeader from "@/components/ui/page-header";
import VerticalMatrixClient from "@/components/vertical/vertical-matrix-client";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import BehindTargetAdvisor from "@/components/ai/behind-target-advisor";

export const dynamic = "force-dynamic";

export default async function VerticalPage() {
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
    const { data: myBu } = await supabase
      .from("business_units")
      .select("id")
      .eq("org_id", orgId)
      .eq("manager_user_id", user.id)
      .maybeSingle();
    scopeBuId = (myBu as any)?.id ?? null;
  }

  const [{ data: bus }, { data: members }, { data: companiesList }] = await Promise.all([
    supabase
      .from("business_units")
      .select("id, code, name, manager_user_id, company_id")
      .eq("org_id", orgId)
      .order("code"),
    supabase
      .from("v_org_members_with_email")
      .select("user_id, full_name, email, role"),
    supabase
      .from("companies")
      .select("id, name, short_code, is_active, sort_order")
      .eq("org_id", orgId)
      .eq("is_active", true)
      .order("sort_order"),
  ]);

  // Posted JE lines bucketed by BU + account_type (paged past the 1000-row cap)
  const jelRows = await fetchAll((from, to) =>
    supabase
      .from("journal_entry_lines")
      .select(`
        id, debit_amount, credit_amount, business_unit_id,
        chart_of_accounts!inner(account_type),
        journal_entries!inner(status, org_id, period_id)
      `)
      .eq("journal_entries.status", "posted")
      .eq("journal_entries.org_id", orgId)
      .order("id", { ascending: true })
      .range(from, to)
  );

  const today = new Date().toISOString().slice(0, 10);
  const { data: currentPeriod } = await supabase
    .from("fiscal_periods")
    .select("id, period_label")
    .eq("org_id", orgId)
    .lte("start_date", today)
    .gte("end_date", today)
    .maybeSingle();

  // Aggregate per BU
  type Aggr = { revenue: number; expense: number; revAOP: number };
  const byBu = new Map<string, Aggr>();
  (jelRows ?? []).forEach((row: any) => {
    const buId: string | null = row.business_unit_id;
    if (!buId) return;
    const t = row.chart_of_accounts?.account_type;
    const cur = byBu.get(buId) ?? { revenue: 0, expense: 0, revAOP: 0 };
    if (t === "revenue") cur.revenue += Number(row.credit_amount) - Number(row.debit_amount);
    if (t === "expense") cur.expense += Number(row.debit_amount) - Number(row.credit_amount);
    byBu.set(buId, cur);
  });

  // Optional budget (AOP) per BU for revenue
  const { data: budgets } = await supabase
    .from("budgets")
    .select("id")
    .eq("org_id", orgId)
    .limit(1);

  if (budgets?.[0]) {
    const bl = await fetchAll((from, to) =>
      supabase
        .from("budget_lines")
        .select(`
          id, amount, business_unit_id,
          chart_of_accounts!inner(account_type)
        `)
        .eq("budget_id", budgets[0].id)
        .order("id", { ascending: true })
        .range(from, to)
    );
    (bl ?? []).forEach((row: any) => {
      if (!row.business_unit_id) return;
      if (row.chart_of_accounts.account_type === "revenue") {
        const cur = byBu.get(row.business_unit_id) ?? { revenue: 0, expense: 0, revAOP: 0 };
        cur.revAOP += Number(row.amount);
        byBu.set(row.business_unit_id, cur);
      }
    });
  }

  const verticals = (bus ?? []).map((b: any) => {
    const v = byBu.get(b.id) ?? { revenue: 0, expense: 0, revAOP: 0 };
    const manager = (members ?? []).find((m: any) => m.user_id === b.manager_user_id);
    return {
      id: b.id,
      code: b.code,
      name: b.name,
      company_id: b.company_id ?? null,
      headName: manager?.full_name ?? `${b.name} Lead`,
      hc: 0, // headcount per vertical — placeholder until we track it
      ...v,
    };
  });

  const shownVerticals = scopeBuId ? verticals.filter((v) => v.id === scopeBuId) : verticals;

  return (
    <>
      <PageHeader
        title="Vertical Performance Matrix"
        subtitle={
          scopeBuId
            ? "Your vertical · Revenue, EBITDA, VPB & Comparisons"
            : "All Business Heads · Revenue, EBITDA, VPB & Comparisons"
        }
      />
      <VerticalMatrixClient
        verticals={shownVerticals}
        companies={(companiesList as any[]) ?? []}
        currentPeriodLabel={currentPeriod?.period_label ?? "—"}
      />

      {/* Behind-target strategy advisor — flags shortfalls vs AOP and shows how to recover */}
      <div className="mt-4">
        <BehindTargetAdvisor
          verticals={shownVerticals.map((v) => ({ code: v.code, name: v.name, revenue: v.revenue, revAOP: v.revAOP }))}
          period={currentPeriod?.period_label ?? "FY 2026-27"}
          scoped={!!scopeBuId}
        />
      </div>

      <div className="mt-4">
        <AIInsightsCard
          page="vertical"
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            period: currentPeriod?.period_label,
            vertical_count: verticals.length,
            verticals_summary: verticals
              .sort((a, b) => b.revenue - a.revenue)
              .slice(0, 5)
              .map((v) => ({
                code: v.code,
                name: v.name,
                rev_inr: v.revenue,
                expense_inr: v.expense,
                rev_aop_inr: v.revAOP,
                achievement_pct: v.revAOP > 0 ? (v.revenue / v.revAOP) * 100 : null,
              })),
            note: "17 EIBLCC verticals. Insurance broking concentration risk: top vertical should not exceed 35% of revenue.",
          }}
        />
      </div>
    </>
  );
}
