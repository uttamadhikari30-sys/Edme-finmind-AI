import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { fetchAll } from "@/lib/supabase/fetch-all";
import PageHeader from "@/components/ui/page-header";
import VPBClient from "@/components/vpb/vpb-client";
import AIInsightsCard from "@/components/ai/ai-insights-card";

export const dynamic = "force-dynamic";

export default async function VPBPage() {
  await requireUser();
  const supabase = createClient();

  const { data: membership } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .limit(1)
    .single()) as { data: { org_id: string; role: string } | null };
  if (!membership) return null;
  const orgId = membership.org_id;
  const canEditTiers = ["owner", "cfo"].includes(membership.role);

  const [{ data: bus }, { data: members }, { data: budgets }, { data: tiers }, { data: companiesList }] = await Promise.all([
    supabase
      .from("business_units")
      .select("id, code, name, manager_user_id, company_id")
      .eq("org_id", orgId)
      .order("code"),
    supabase
      .from("v_org_members_with_email")
      .select("user_id, full_name"),
    supabase.from("budgets").select("id").eq("org_id", orgId).limit(1),
    supabase
      .from("vpb_tiers")
      .select("id, label, min_pct, max_pct, vpb_pct, tone, priority, is_active")
      .eq("org_id", orgId)
      .order("priority"),
    supabase
      .from("companies")
      .select("id, name, short_code, is_active, sort_order")
      .eq("org_id", orgId)
      .eq("is_active", true)
      .order("sort_order"),
  ]);

  // Aggregate revenue / expense per BU from posted JEs (paged past the 1000-row cap)
  const jelRows = await fetchAll((from, to) =>
    supabase
      .from("journal_entry_lines")
      .select(`
        id, debit_amount, credit_amount, business_unit_id,
        chart_of_accounts!inner(account_type),
        journal_entries!inner(status, org_id)
      `)
      .eq("journal_entries.status", "posted")
      .eq("journal_entries.org_id", orgId)
      .order("id", { ascending: true })
      .range(from, to)
  );

  const byBu = new Map<string, { revenue: number; expense: number; revAOP: number }>();
  (jelRows ?? []).forEach((row: any) => {
    const buId: string | null = row.business_unit_id;
    if (!buId) return;
    const t = row.chart_of_accounts?.account_type;
    const cur = byBu.get(buId) ?? { revenue: 0, expense: 0, revAOP: 0 };
    if (t === "revenue") cur.revenue += Number(row.credit_amount) - Number(row.debit_amount);
    if (t === "expense") cur.expense += Number(row.debit_amount) - Number(row.credit_amount);
    byBu.set(buId, cur);
  });

  // AOP per BU
  if (budgets?.[0]) {
    const bl = await fetchAll((from, to) =>
      supabase
        .from("budget_lines")
        .select(`id, amount, business_unit_id, chart_of_accounts!inner(account_type)`)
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
      ...v,
    };
  });

  return (
    <>
      <PageHeader
        title="Variable Pay (VPB) Calculator"
        subtitle="Tier-based incentive engine · All 15 Verticals · FY 2025-26 · Click any figure to drill down"
      />
      <VPBClient
        verticals={verticals}
        companies={(companiesList as any[]) ?? []}
        orgId={orgId}
        tiers={(tiers as any[]) ?? []}
        canEditTiers={canEditTiers}
      />
      <div className="mt-4">
        <AIInsightsCard
          page="vpb"
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            vertical_count: verticals.length,
            tier_count: (tiers as any[])?.length ?? 0,
            pool_pct: 4.2,
            note: "VPB pool for 17 EIBLCC business heads. Industry sweet spot: 3.5-5% of revenue, tier multiplier escalates above 110% achievement.",
          }}
        />
      </div>
    </>
  );
}
