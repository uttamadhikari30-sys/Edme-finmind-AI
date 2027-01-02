import { rowsOf } from "@/lib/supabase/rows";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import CostControlClient from "@/components/cost/cost-control-client";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { loadDeptHeads } from "@/lib/pl/dept-cost";
import { planYears } from "@/lib/pl/head-data";
import { DEPT_COST_TITLE } from "@/lib/dept-costs/model";
import { PAYROLL_EDITORS } from "@/lib/payroll/model";
import { loadOpenPay } from "@/lib/payroll/server";
import { unitLabel } from "@/lib/scope";

export const dynamic = "force-dynamic";

export default async function CostControlPage() {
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
  if ((member.role || "").toLowerCase() === "bh") redirect("/dashboard"); // Finance function
  const orgId = member.org_id;

  const bus = rowsOf(await supabase.from("business_units").select("id, code, name").eq("org_id", orgId).order("code")).map((b) => ({ ...b, name: unitLabel(b) }));
  const cost = await loadCostConfig(supabase, orgId);
  const [{ heads, incomplete }, open] = await Promise.all([loadDeptHeads(supabase, orgId, cost.books!.fy, planYears(cost).fy), loadOpenPay(supabase, orgId, cost.books!.fy)]);
  const role = (member.role || "").toLowerCase();

  return (
    <>
      <PageHeader
        title="Cost Control"
        subtitle={`AOP and Actual MIS month on month. Every figure comes from ${DEPT_COST_TITLE} and Payroll Cost`}
      />
      <CostControlClient bus={bus} cost={cost} heads={heads} incomplete={incomplete} open={open} payroll={PAYROLL_EDITORS.includes(role)} />
    </>
  );
}
