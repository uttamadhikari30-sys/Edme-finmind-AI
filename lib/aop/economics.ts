import type { SupabaseClient } from "@supabase/supabase-js";
import { growthOn, loadBase } from "@/lib/aop/base";
import { committedBrokerage } from "@/lib/aop/brokerage";
import { isFee, isOwn, loadPlanCosts, sumCost } from "@/lib/aop/plan-costs";
import { yearBeside } from "@/lib/aop/plan-year";
import { GROWTH_STEPS } from "@/lib/aop/status";
import { fetchAll } from "@/lib/supabase/fetch-all";

/**
 * Shared, server-authoritative AOP economics for one vertical.
 *
 * Used by the submission, Finance-update and approvals flows so every stage
 * computes the same committed brokerage / cost / profit from saved data —
 * never trusting numbers posted from the client.
 */

export * from "@/lib/aop/brokerage";

/** The label of the mid office and support cost that Finance types in AOP Approvals. */
export const OVERHEAD_LINE = "Mid & support cost";

export type Stance = "conservative" | "moderate" | "aggressive";

export function stanceFromGrowth(growthPct: number): Stance {
  if (growthPct < GROWTH_STEPS[0]) return "conservative";
  if (growthPct <= GROWTH_STEPS[1]) return "moderate";
  return "aggressive";
}

export type VerticalEconomics = {
  committedBrokerage: number;
  /** Distribution fees, which come off it. Retail pays them. */
  fees: number;
  ownCost: number;
  operatingProfit: number;
  growthPct: number;
  stance: Stance;
  planLines: number;
};

/**
 * Committed brokerage (effective rate after IRDAI), BH own cost (hiring +
 * direct, with what departments charged to it), operating profit after distribution fees, and growth on the Latest Estimate of the year before, for a single BU.
 */
export async function computeVerticalEconomics(
  supabase: SupabaseClient,
  orgId: string,
  buId: string,
  planFy: string
): Promise<VerticalEconomics> {
  const [plan, costs, base] = await Promise.all([
    fetchAll<any>((a, b) => supabase.from("aop_plan_lines").select("id, planned_premium, brokerage_pct, irdai_pct, conversion_pct, basis").eq("org_id", orgId).eq("business_unit_id", buId).eq("fiscal_year", planFy).eq("included", true).order("id").range(a, b)),
    loadPlanCosts(supabase, orgId, planFy, buId, false),
    loadBase(supabase, orgId, buId, yearBeside(planFy, -1)),
  ]);
  const committed = plan.reduce((t: number, p: any) => t + committedBrokerage(p), 0), ownCost = sumCost(costs, isOwn), fees = sumCost(costs, isFee);
  const growthPct = growthOn(committed, base.of(buId).revenue) ?? 0;

  return {
    committedBrokerage: committed,
    fees,
    ownCost,
    operatingProfit: committed - fees - ownCost,
    growthPct,
    stance: stanceFromGrowth(growthPct),
    planLines: plan.length,
  };
}
