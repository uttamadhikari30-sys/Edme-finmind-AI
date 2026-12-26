import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import DeptCostsClient from "@/components/dept-costs/dept-costs-client";
import { deptLabel, headOf } from "@/lib/dept-costs/model";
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
          actor.kind === "dept" ? `Record each vendor and cost, assign it to a vertical or common cost, and submit to the ${headOf(actor.department!) ?? "CFO"}`
          : actor.kind === "hod" ? `Review the cost submitted by ${actor.departments.map(deptLabel).join(", ")}, then approve it or return it for revision`
          : "Non-payroll costs by department. Current-year figures are imported from Excel; next year's AOP is submitted by each department"
        }
      />
      <DeptCostsClient actor={{ kind: actor.kind, department: actor.department, departments: actor.departments }} {...data} />
    </>
  );
}
