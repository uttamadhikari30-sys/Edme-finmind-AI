import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import AopHeadPLClient from "@/components/pl/aop-head-pl-client";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { impactByUnit } from "@/lib/pl/paper";
import { loadPlanLines } from "@/lib/aop/plan-lines";
import { PLAN_GROWTH, planIsEstimate } from "@/lib/pl/head-data";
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
  const [cost, planLines] = await Promise.all([loadCostConfig(supabase, orgId), loadPlanLines(supabase, orgId, PLAN_FY)]);

  const [{ data: bus }, { data: companiesList }] = await Promise.all([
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
        title="Management P&L (Yearly)"
        subtitle={planIsEstimate(cost) ? `${PLAN_FY} management estimate: ${BASIS_FY} Latest Estimate plus ${Math.round((PLAN_GROWTH - 1) * 100)}%. For plans submitted by the verticals, refer to Board Review` : `${PLAN_FY} approved AOP, compared with ${BASIS_FY}`}
      />
      <AopHeadPLClient
        planFy={PLAN_FY}
        basisFy={BASIS_FY}
        bus={bus ?? []}
        companies={(companiesList as any[]) ?? []}
        cost={cost}
        impact={impactByUnit(planLines)}
      />
    </>
  );
}
