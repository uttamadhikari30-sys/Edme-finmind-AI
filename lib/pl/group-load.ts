/** What P&L Builder and its Excel file work from. Server side. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadPlanLines } from "@/lib/aop/plan-lines";
import { planYear } from "@/lib/aop/plan-year";
import { loadStructure } from "@/lib/groups-load";
import { loadCostConfig } from "./cost-config";
import { impactByUnit } from "./paper";

export async function loadBuilder(supabase: SupabaseClient, orgId: string) {
  const plan = planYear(supabase, orgId);
  const [structure, cost, aop, lines] = await Promise.all([
    loadStructure(supabase, orgId),
    loadCostConfig(supabase, orgId),
    // The AOP is compared with the year before it, which is not this year any more once the year of the AOP has begun.
    plan.then((p) => (p.begun ? loadCostConfig(supabase, orgId, undefined, { aop: true }) : undefined)),
    plan.then((p) => loadPlanLines(supabase, orgId, p.fy)),
  ]);
  return { structure, cost, aop, impact: impactByUnit(lines) };
}
