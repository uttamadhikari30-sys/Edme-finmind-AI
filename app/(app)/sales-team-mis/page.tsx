import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import SalesTeamMisClient from "@/components/sales/sales-team-mis-client";
import { withUnassigned } from "@/lib/pl/teams";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { rowsOf } from "@/lib/supabase/rows";

export const dynamic = "force-dynamic";

async function loadTeamContext(supabase: ReturnType<typeof createClient>, orgId: string) {
  const [busQ, teamsQ] = await Promise.all([
    supabase.from("business_units").select("id, code, name, team_id:reporting_unit_id").eq("org_id", orgId).order("code"),
    supabase.from("reporting_units").select("id, name, code").eq("org_id", orgId).order("sort_order"),
  ]);
  return { bus: rowsOf(busQ), teams: rowsOf(teamsQ) };
}

export default async function SalesTeamMisPage() {
  await requireUser();
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: member, error } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user?.id ?? "")
    .limit(1)
    .maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (error) throw error;
  if (!member) return null;
  if ((member.role || "").toLowerCase() === "bh") redirect("/dashboard");
  const orgId = member.org_id;

  const { bus, teams } = await loadTeamContext(supabase, orgId);
  const cost = await loadCostConfig(supabase, orgId);

  return (
    <>
      <PageHeader title="Sales Team MIS" subtitle="Contribution-margin P&L by sales team: Actual, AOP and Latest Estimate" />
      <SalesTeamMisClient {...withUnassigned(teams, bus)} cost={cost} />
    </>
  );
}
