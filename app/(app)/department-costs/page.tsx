import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import DeptCostsClient from "@/components/dept-costs/dept-costs-client";
import { deptLabel, fyFor } from "@/lib/dept-costs/model";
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
        title={actor.department ? `${deptLabel(actor.department)} Department Costs` : "Department Costs"}
        subtitle={actor.kind === "dept" ? "Enter each vendor and cost, choose who it is for, then submit to the CFO" : "Non-payroll costs from Admin, Marketing, HR, Legal and Finance"}
      />
      <DeptCostsClient actor={{ kind: actor.kind, department: actor.department }} years={{ last: fyFor(-1), current: fyFor(0), next: fyFor(1) }} {...data} />
    </>
  );
}
