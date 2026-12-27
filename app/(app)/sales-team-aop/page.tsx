import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import SalesTeamAopClient from "@/components/sales/sales-team-aop-client";
import { withUnassigned } from "@/lib/pl/teams";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { planIsEstimate } from "@/lib/pl/head-data";
import { fyFor } from "@/lib/dept-costs/model";

export const dynamic = "force-dynamic";

export default async function SalesTeamAopPage() {
  await requireUser();
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: member } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user?.id ?? "")
    .limit(1)
    .single()) as { data: { org_id: string; role: string } | null };
  if (!member) return null;
  if ((member.role || "").toLowerCase() === "bh") redirect("/dashboard");
  const orgId = member.org_id;

  const [{ data: bus }, { data: teams }] = await Promise.all([
    supabase.from("business_units").select("id, name, team_id:reporting_unit_id").eq("org_id", orgId).order("code"),
    supabase.from("reporting_units").select("id, name, code").eq("org_id", orgId).order("sort_order"),
  ]);
  const cost = await loadCostConfig(supabase, orgId);

  return (
    <>
      <PageHeader title="Sales Team AOP" subtitle={`${fyFor(1)} ${planIsEstimate(cost) ? "management estimate" : "approved AOP"} by sales team, compared with the ${fyFor(0)} Latest Estimate and AOP`} />
      <SalesTeamAopClient {...withUnassigned((teams as any) ?? [], (bus as any) ?? [])} cost={cost} />
    </>
  );
}
