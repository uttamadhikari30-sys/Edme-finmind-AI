import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import DeptCostsClient from "@/components/dept-costs/dept-costs-client";
import { DEPT_COST_TITLE, deptLabel, enteredHere, headOf, sheetLabel } from "@/lib/dept-costs/model";
import { getActor, loadDeptCosts } from "@/lib/dept-costs/server";
import { loadPageRules } from "@/lib/allocation/sharing";

export const dynamic = "force-dynamic";

export default async function DepartmentCostsPage({ searchParams }: { searchParams?: { view?: string; year?: string } }) {
  await requireUser();
  const supabase = createClient();
  const actor = await getActor(supabase);
  if (!actor) redirect("/dashboard");
  const all = actor.kind === "cfo" || actor.kind === "finance" || actor.kind === "ceo"; // a department may not see the rules
  const [data, rules] = await Promise.all([loadDeptCosts(supabase, actor.orgId, actor), all ? loadPageRules(supabase, actor.orgId, actor.kind !== "ceo") : null]), own = actor.departments.map((d) => sheetLabel(d, data.verticals)).join(" and ");
  const { current, next } = data.years, /** The year of this AOP has begun. */ begun = next === data.years.running;
  return (
    <DeptCostsClient
        title={DEPT_COST_TITLE} start={searchParams}
        subtitle={
          actor.kind === "dept" ? begun ? `${own}: enter the ${next} AOP beside the cost of ${current}, then submit to the ${headOf(actor.departments[0]) ?? "CFO"}` : `${own}: enter next year's AOP beside this year's cost, then submit to the ${headOf(actor.departments[0]) ?? "CFO"}. You can also change a vendor or add an expense in this year`
          : actor.kind === "hod" ? `Review the cost submitted by ${actor.departments.map(deptLabel).join(", ")}, then approve it or send it back`
          : begun ? `The ${next} AOP stays open here until it is approved. It is entered by the department, Finance, the CFO or the Owner, beside the cost of ${current}`
          : `This year's ${enteredHere(data.sheets, data.lines, data.years.current).length ? "actual is" : "AOP and actual are"} imported from Excel; next year's AOP is entered by the department, Finance, the CFO or the Owner`
        }
        actor={{ kind: actor.kind, department: actor.department, departments: actor.departments }} {...data} rules={rules}
    />
  );
}
