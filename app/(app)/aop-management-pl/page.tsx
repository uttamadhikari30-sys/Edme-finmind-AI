import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { fetchAll } from "@/lib/supabase/fetch-all";
import PageHeader from "@/components/ui/page-header";
import AopHeadPLClient from "@/components/pl/aop-head-pl-client";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { fyFor } from "@/lib/dept-costs/model";

export const dynamic = "force-dynamic";

const PLAN_FY = fyFor(1);
const BASIS_FY = fyFor(0);

export default async function AopManagementPLPage() {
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
  if (role === "bh") redirect("/dashboard"); // company-level plan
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

  // Per-vertical share of company revenue (from the ledger) — lets a selected
  // vertical show its slice of the plan, consistent with the MIS P&L.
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

  return (
    <>
      <PageHeader
        title="Management P&L (Yearly)"
        subtitle={`${PLAN_FY} Management estimate based on ${BASIS_FY}. For plans submitted by the verticals, refer to Board Review`}
      />
      <AopHeadPLClient
        planFy={PLAN_FY}
        basisFy={BASIS_FY}
        bus={bus ?? []}
        companies={(companiesList as any[]) ?? []}
        buShares={buShares}
        cost={cost}
      />
    </>
  );
}
