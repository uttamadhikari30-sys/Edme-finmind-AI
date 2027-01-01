import type { SupabaseClient } from "@supabase/supabase-js";
import { loadPlanned, misLines, nowOf, phasePlan, type AopLine, type PhasedUnit, type Planned } from "@/lib/aop/phasing";
import { loadRegister } from "@/lib/pl/books";
import { aopLines } from "@/lib/dashboard-year";
import { yearBeside } from "@/lib/aop/plan-year";

/** The AOP of a year by month: what Board Review shows and what approving it writes into MIS. */
export async function loadPhased(supabase: SupabaseClient, orgId: string, fy: string): Promise<{ units: PhasedUnit[]; lines: AopLine[]; split: Planned["split"] }> {
  const budget = await supabase.from("budgets").select("id").eq("org_id", orgId).eq("fiscal_year", yearBeside(fy, -1)).order("created_at", { ascending: false }).limit(1);
  if (budget.error) throw budget.error;
  const [planned, policies, now] = await Promise.all([loadPlanned(supabase, orgId, fy), loadRegister(supabase, orgId), aopLines(supabase, budget.data?.[0]?.id)]);
  const units = phasePlan(planned, policies, nowOf(now));
  return { units, lines: misLines(units, planned.accounts), split: planned.split };
}
