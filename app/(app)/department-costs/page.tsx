import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import DeptCostsClient from "@/components/dept-costs/dept-costs-client";
import { deptLabel, fyFor, headOf } from "@/lib/dept-costs/model";
import { getActor, loadDeptCosts } from "@/lib/dept-costs/server";

export const dynamic = "force-dynamic";

export default async function DepartmentCostsPage() {
  await requireUser();
  const supabase = createClient();
  const actor = await getActor(supabase);
  if (!actor) redirect("/dashboard");
  const data = await loadDeptCosts(supabase, actor.orgId);
  return (
    <>
      <PageHeader
        title={actor.kind === "hod" ? "Department Cost Approvals" : actor.department ? `${deptLabel(actor.department)} Department Costs` : "Department Costs"}
        subtitle={
          actor.kind === "dept" ? `Enter each vendor and cost, choose who it is for, then submit to the ${headOf(actor.department!) ?? "CFO"}`
          : actor.kind === "hod" ? `Check the cost from ${actor.departments.map(deptLabel).join(", ")}, then approve it or send it back`
          : "Non-payroll costs. Each department's head approves first, then the CFO"
        }
      />
      <DeptCostsClient actor={{ kind: actor.kind, department: actor.department, departments: actor.departments }} years={{ last: fyFor(-1), current: fyFor(0), next: fyFor(1) }} {...data} />
    </>
  );
}
