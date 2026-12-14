import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import AopHeadPLClient from "@/components/pl/aop-head-pl-client";
import { computeHead } from "@/lib/pl/head-structure";
import { getHeadValues } from "@/lib/pl/head-data";

export const dynamic = "force-dynamic";

const PLAN_FY = "FY 2027-28";
const BASIS_FY = "FY 2026-27";

export default async function AopManagementPLPage() {
  await requireUser();
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: member } = (await supabase
    .from("org_members")
    .select("role")
    .eq("user_id", user?.id ?? "")
    .limit(1)
    .single()) as { data: { role: string } | null };
  const role = (member?.role || "").toLowerCase();
  if (role === "bh") redirect("/dashboard"); // company-level plan

  const allMonths = Array.from({ length: 12 }, (_, i) => i);
  const plan = computeHead(getHeadValues("aop_plan", allMonths));
  const basis = computeHead(getHeadValues("mis_actual", allMonths));
  const basisAop = computeHead(getHeadValues("mis_aop", allMonths));

  return (
    <>
      <PageHeader
        title="AOP P&L — Management"
        subtitle={`${PLAN_FY} operating plan · contribution-margin head structure · basis ${BASIS_FY} actual`}
      />
      <AopHeadPLClient plan={plan} basis={basis} basisAop={basisAop} planFy={PLAN_FY} basisFy={BASIS_FY} />
    </>
  );
}
