import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { fetchAll } from "@/lib/supabase/fetch-all";
import PageHeader from "@/components/ui/page-header";
import SalesTeamMisClient from "@/components/sales/sales-team-mis-client";
import { withUnassigned } from "@/lib/pl/teams";
import { loadCostConfig } from "@/lib/pl/cost-config";

export const dynamic = "force-dynamic";

async function loadTeamContext(supabase: ReturnType<typeof createClient>, orgId: string) {
  const [{ data: bus }, { data: teams }] = await Promise.all([
    supabase.from("business_units").select("id, name, team_id:reporting_unit_id").eq("org_id", orgId).order("code"),
    supabase.from("reporting_units").select("id, name, code").eq("org_id", orgId).order("sort_order"),
  ]);
  const lines = await fetchAll((from, to) =>
    supabase
      .from("journal_entry_lines")
      .select(`id, business_unit_id, debit_amount, credit_amount, chart_of_accounts!inner(account_type), journal_entries!inner(status, org_id)`)
      .eq("journal_entries.status", "posted")
      .eq("journal_entries.org_id", orgId)
      .order("id", { ascending: true })
      .range(from, to)
  );
  const revByBu: Record<string, number> = {};
  let totalRev = 0;
  (lines ?? []).forEach((r: any) => {
    if (r.chart_of_accounts.account_type !== "revenue") return;
    const net = Number(r.credit_amount) - Number(r.debit_amount);
    totalRev += net;
    if (r.business_unit_id) revByBu[r.business_unit_id] = (revByBu[r.business_unit_id] ?? 0) + net;
  });
  const buShares: Record<string, number> = {};
  if (totalRev > 0) for (const [bu, v] of Object.entries(revByBu)) buShares[bu] = v / totalRev;
  return { bus: bus ?? [], teams: teams ?? [], buShares };
}

export default async function SalesTeamMisPage() {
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

  const { bus, teams, buShares } = await loadTeamContext(supabase, orgId);
  const cost = await loadCostConfig(supabase, orgId);

  return (
    <>
      <PageHeader title="Sales Team MIS" subtitle="Contribution-margin P&L by sales team — teams roll up their verticals · Actual vs AOP, Prior Year, LE" />
      <SalesTeamMisClient {...withUnassigned((teams as any) ?? [], (bus as any) ?? [])} buShares={buShares} cost={cost} />
    </>
  );
}
