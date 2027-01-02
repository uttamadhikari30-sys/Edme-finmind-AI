import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import DeptCostsClient from "@/components/dept-costs/dept-costs-client";
import { DEPT_COST_TITLE, deptLabel, enteredHere, headOf, sheetLabel } from "@/lib/dept-costs/model";
import { getActor, loadDeptCosts } from "@/lib/dept-costs/server";

export const dynamic = "force-dynamic";

export default async function DepartmentCostsPage({ searchParams }: { searchParams?: { view?: string; year?: string } }) {
  await requireUser();
  const supabase = createClient();
  const actor = await getActor(supabase);
  if (!actor) redirect("/dashboard");
  const data = await loadDeptCosts(supabase, actor.orgId, actor), own = actor.departments.map((d) => sheetLabel(d, data.verticals)).join(" and ");
  return (
    <DeptCostsClient
        title={DEPT_COST_TITLE} start={searchParams}
        subtitle={
          actor.kind === "dept" ? `${own}: enter next year's AOP beside this year's cost, then submit to the ${headOf(actor.departments[0]) ?? "CFO"}. You can also change a vendor or add an expense in this year`
          : actor.kind === "hod" ? `Review the cost submitted by ${actor.departments.map(deptLabel).join(", ")}, then approve it or return it for revision`
          : `This year's ${enteredHere(data.sheets, data.lines, data.years.current).length ? "actual is" : "AOP and actual are"} imported from Excel; next year's AOP is entered by the department, Finance, the CFO or the Owner`
        }
        actor={{ kind: actor.kind, department: actor.department, departments: actor.departments }} {...data}
    />
  );
}
