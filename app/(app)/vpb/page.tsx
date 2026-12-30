import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import VPBClient from "@/components/vpb/vpb-client";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import { loadBase } from "@/lib/aop/base";
import { loadPerformance } from "@/lib/performance";
import { rowsOf } from "@/lib/supabase/rows";
import { loadTiers, POOL_PCT } from "@/lib/vpb/tiers";

export const dynamic = "force-dynamic";

export default async function VPBPage() {
  const user = await requireUser();
  const supabase = createClient();

  const { data: membership, error } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (error) throw error;
  if (!membership) return null;
  const orgId = membership.org_id;
  const canEditTiers = ["owner", "cfo"].includes(membership.role);

  const [unitsQ, { data: members }, perf, base, tiers, companiesQ] = await Promise.all([
    supabase
      .from("business_units")
      .select("id, code, name, manager_user_id, company_id")
      .eq("org_id", orgId)
      .order("code"),
    supabase
      .from("v_org_members_with_email")
      .select("user_id, full_name"),
    loadPerformance(supabase, orgId),
    loadBase(supabase, orgId),
    loadTiers(supabase, orgId),
    supabase
      .from("companies")
      .select("id, name, short_code, is_active, sort_order")
      .eq("org_id", orgId)
      .eq("is_active", true)
      .order("sort_order"),
  ]);

  const verticals = rowsOf(unitsQ).map((b) => {
    const manager = (members ?? []).find((m: any) => m.user_id === b.manager_user_id);
    return {
      id: b.id,
      code: b.code,
      name: b.name,
      company_id: b.company_id ?? null,
      headName: manager?.full_name ?? `${b.name} Lead`,
      ...perf.of(b.id),
      estimate: base.of(b.id),
    };
  });

  return (
    <>
      <PageHeader
        title="Variable Pay (VPB)"
        subtitle={perf.months ? `${perf.label} · Actual against AOP for the same months` : `Actual against AOP, ${perf.fy}`}
      />
      <VPBClient
        verticals={verticals}
        companies={rowsOf(companiesQ)}
        orgId={orgId}
        tiers={tiers}
        canEditTiers={canEditTiers}
        posted={perf.months > 0}
      />
      <div className="mt-4">
        <AIInsightsCard
          page="vpb"
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            vertical_count: verticals.length,
            tier_count: tiers.length,
            pool_pct: POOL_PCT,
            note: "Variable pay pool and tiers of the Business Heads, as set by the company.",
          }}
        />
      </div>
    </>
  );
}
