import { ASSISTANT } from "@/lib/ui/assistant";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { fetchAll } from "@/lib/supabase/fetch-all";
import PageHeader from "@/components/ui/page-header";
import CostControlClient from "@/components/cost/cost-control-client";
import { loadCostConfig } from "@/lib/pl/cost-config";

export const dynamic = "force-dynamic";

export default async function CostControlPage() {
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
  if ((member.role || "").toLowerCase() === "bh") redirect("/dashboard"); // Finance function
  const orgId = member.org_id;

  const { data: bus } = await supabase
    .from("business_units")
    .select("id, code, name")
    .eq("org_id", orgId)
    .order("code");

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

  const cost = await loadCostConfig(supabase, orgId);
  const canEdit = ["owner", "finance"].includes((member.role || "").toLowerCase());

  return (
    <>
      <PageHeader
        title="Cost Control"
        subtitle={`The master cost sheet. A change to any expense head updates MIS, AOP, month-on-month and ${ASSISTANT}. Payroll, travel and administrative cost by Direct, Mid Office and Support.`}
      />
      <CostControlClient bus={bus ?? []} buShares={buShares} cost={cost} canEdit={canEdit} />
    </>
  );
}
