/** What P&L Builder and its Excel file work from. Server side. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadPlanLines } from "@/lib/aop/plan-lines";
import { planYear } from "@/lib/aop/plan-year";
import { loadStructureFor } from "@/lib/groups-load";
import type { Mine } from "@/lib/own-vertical";
import { loadCostConfig } from "./cost-config";
import { impactByUnit } from "./paper";

/** `mine`: a Managing Director, who has more than one vertical. Nothing about another vertical is read. */
export async function loadBuilder(supabase: SupabaseClient, orgId: string, mine: Mine | null) {
  const plan = planYear(supabase, orgId), only = mine?.only;
  const [structure, cost, aop, lines] = await Promise.all([
    loadStructureFor(supabase, orgId, mine),
    loadCostConfig(supabase, orgId, only),
    // The AOP is compared with the year before it, which is not this year any more once the year of the AOP has begun.
    plan.then((p) => (p.begun ? loadCostConfig(supabase, orgId, only, { aop: true }) : undefined)),
    plan.then((p) => loadPlanLines(supabase, orgId, p.fy, only)),
  ]);
  return { structure: structure!, cost, aop, impact: impactByUnit(lines) };
}
