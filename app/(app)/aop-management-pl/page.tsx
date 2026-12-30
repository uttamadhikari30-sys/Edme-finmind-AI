import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import AopHeadPLClient from "@/components/pl/aop-head-pl-client";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { impactByUnit } from "@/lib/pl/paper";
import { loadPlanLines } from "@/lib/aop/plan-lines";
import { planSource } from "@/lib/pl/head-data";
import { planYear } from "@/lib/aop/plan-year";
import { rowsOf } from "@/lib/supabase/rows";

export const dynamic = "force-dynamic";

export default async function AopManagementPLPage() {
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
  if (role === "bh") redirect("/dashboard"); // company-level plan
  const orgId = member.org_id, { fy: PLAN_FY, basis: BASIS_FY } = await planYear(supabase, orgId);
  const [cost, planLines, bus, companies] = await Promise.all([
    loadCostConfig(supabase, orgId, undefined, { aop: true }),
    loadPlanLines(supabase, orgId, PLAN_FY),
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
        subtitle={`${PLAN_FY} · ${planSource(cost)}`}
      />
      <AopHeadPLClient
        planFy={PLAN_FY}
        basisFy={BASIS_FY}
        bus={rowsOf(bus)}
        companies={rowsOf(companies)}
        cost={cost}
        impact={impactByUnit(planLines)}
      />
    </>
  );
}
