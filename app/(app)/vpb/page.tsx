import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import VPBClient from "@/components/vpb/vpb-client";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import { loadPerformance } from "@/lib/performance";

export const dynamic = "force-dynamic";

export default async function VPBPage() {
  const user = await requireUser();
  const supabase = createClient();

  const { data: membership } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user.id)
    .limit(1)
    .single()) as { data: { org_id: string; role: string } | null };
  if (!membership) return null;
  const orgId = membership.org_id;
  const canEditTiers = ["owner", "cfo"].includes(membership.role);

  const [{ data: bus }, { data: members }, perf, { data: tiers }, { data: companiesList }] = await Promise.all([
    supabase
      .from("business_units")
      .select("id, code, name, manager_user_id, company_id")
      .eq("org_id", orgId)
      .order("code"),
    supabase
      .from("v_org_members_with_email")
      .select("user_id, full_name"),
    loadPerformance(supabase, orgId),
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

  const verticals = (bus ?? []).map((b: any) => {
    const manager = (members ?? []).find((m: any) => m.user_id === b.manager_user_id);
    return {
      id: b.id,
      code: b.code,
      name: b.name,
      company_id: b.company_id ?? null,
      headName: manager?.full_name ?? `${b.name} Lead`,
      ...perf.of(b.id),
    };
  });

  return (
    <>
      <PageHeader
        title="Variable Pay (VPB) Calculator"
        subtitle={`${perf.label} · actual against the AOP for the same months`}
      />
      <VPBClient
        verticals={verticals}
        companies={(companiesList as any[]) ?? []}
        orgId={orgId}
        tiers={(tiers as any[]) ?? []}
        canEditTiers={canEditTiers}
        months={perf.months}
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
            note: "VPB pool for the business heads. Industry sweet spot: 3.5-5% of revenue, tier multiplier escalates above 110% achievement.",
          }}
        />
      </div>
    </>
  );
}
