import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import MomHeadClient from "@/components/pl/mom-head-client";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { rowsOf } from "@/lib/supabase/rows";

export const dynamic = "force-dynamic";

export default async function ManagementPLMomPage() {
  await requireUser();
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: member, error: unread } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user?.id ?? "")
    .limit(1)
    .maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (unread) throw unread;
  if (!member) return null;
  const role = (member.role || "").toLowerCase();
  if (role === "bh") redirect("/dashboard"); // company-level
  const orgId = member.org_id;
  const cost = await loadCostConfig(supabase, orgId);

  const [unitsQ, companiesQ] = await Promise.all([
    supabase.from("business_units").select("id, code, name, company_id").eq("org_id", orgId).order("code"),
    supabase
      .from("companies")
      .select("id, name, short_code, is_active, sort_order")
      .eq("org_id", orgId)
      .eq("is_active", true)
      .order("sort_order"),
  ]);

  return (
    <>
      <PageHeader
        title="Management P&L (Monthly)"
        subtitle="The AOP, the actual and the Latest Estimate by month, in the contribution-margin structure"
      />
      <MomHeadClient bus={rowsOf(unitsQ)} companies={rowsOf(companiesQ)} cost={cost} />
    </>
  );
}
