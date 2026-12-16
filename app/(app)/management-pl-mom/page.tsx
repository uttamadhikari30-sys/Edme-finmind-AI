import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { fetchAll } from "@/lib/supabase/fetch-all";
import PageHeader from "@/components/ui/page-header";
import MomHeadClient from "@/components/pl/mom-head-client";
import { loadCostConfig } from "@/lib/pl/cost-config";

export const dynamic = "force-dynamic";

export default async function ManagementPLMomPage() {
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
  const role = (member.role || "").toLowerCase();
  if (role === "bh") redirect("/dashboard"); // company-level
  const orgId = member.org_id;
  const cost = await loadCostConfig(supabase, orgId);

  const [{ data: bus }, { data: companiesList }] = await Promise.all([
    supabase.from("business_units").select("id, code, name, company_id").eq("org_id", orgId).order("code"),
    supabase
      .from("companies")
      .select("id, name, short_code, is_active, sort_order")
      .eq("org_id", orgId)
      .eq("is_active", true)
      .order("sort_order"),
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

  const now = new Date();
  const fyStart = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const fyLabel = `FY ${fyStart}-${String(fyStart + 1).slice(2)}`;

  return (
    <>
      <PageHeader
        title="Management P&L — Month-on-Month"
        subtitle={`${fyLabel} actuals · contribution-margin head structure, Apr → Mar`}
      />
      <MomHeadClient fyLabel={fyLabel} fyStart={fyStart} bus={bus ?? []} companies={(companiesList as any[]) ?? []} buShares={buShares} cost={cost} />
    </>
  );
}
