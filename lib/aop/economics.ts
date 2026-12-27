import type { SupabaseClient } from "@supabase/supabase-js";
import { isOwn, loadPlanCosts, sumCost } from "@/lib/aop/plan-costs";

/**
 * Shared, server-authoritative AOP economics for one vertical.
 *
 * Used by the submission, Finance-update and approvals flows so every stage
 * computes the same committed brokerage / cost / profit from saved data —
 * never trusting numbers posted from the client.
 */

export const AOP_CONV_THRESHOLD = 60; // new business counts only at ≥ 60% conversion

/** The label of a mid & support figure typed in Approvals instead of the Cost Planner. */
export const OVERHEAD_LINE = "Mid & support cost";

type Line = { planned_premium: any; brokerage_pct: any; irdai_pct?: any; conversion_pct: any; basis: any };
/** Renewals always count; new business only from the threshold up. */
export const isCommitted = (l: Pick<Line, "basis" | "conversion_pct">) => l.basis === "renewal" || Number(l.conversion_pct) >= AOP_CONV_THRESHOLD;
/** Brokerage on a plan line before the IRDAI consultation paper. */
export const brokerageBefore = (l: Line) => (Number(l.planned_premium) * Number(l.brokerage_pct)) / 100;
/** What the consultation paper adds to a line, or takes off it. */
export const paperImpact = (l: Line) => (brokerageBefore(l) * (Number(l.irdai_pct) || 0)) / 100;
/** Brokerage on a plan line, after the consultation paper. */
export const lineBrokerage = (l: Line) => brokerageBefore(l) + paperImpact(l);
/** What a plan line adds to committed brokerage. Every AOP page uses this. */
export const committedBrokerage = (l: Line) => (isCommitted(l) ? lineBrokerage(l) : 0);

export type Stance = "conservative" | "moderate" | "aggressive";

export function stanceFromGrowth(growthPct: number): Stance {
  if (growthPct < 5) return "conservative";
  if (growthPct <= 18) return "moderate";
  return "aggressive";
}

/** "FY 2027-28" → "FY 2026-27" (the basis year used for growth). */
export function priorFiscalYear(fy: string): string {
  const m = fy.match(/(\d{4})-(\d{2})/);
  if (!m) return fy;
  const start = parseInt(m[1], 10) - 1;
  return `FY ${start}-${String(start + 1).slice(2)}`;
}

export type VerticalEconomics = {
  committedBrokerage: number;
  ownCost: number;
  operatingProfit: number;
  growthPct: number;
  stance: Stance;
  planLines: number;
};

/**
 * Committed brokerage (effective rate after IRDAI), BH own cost (hiring +
 * direct, with what departments charged to it), operating profit and growth vs the basis year, for a single BU.
 */
export async function computeVerticalEconomics(
  supabase: SupabaseClient,
  orgId: string,
  buId: string,
  planFy: string,
  basisFy: string
): Promise<VerticalEconomics> {
  const { data: plan } = await supabase
    .from("aop_plan_lines")
    .select("planned_premium, brokerage_pct, irdai_pct, conversion_pct, basis")
    .eq("org_id", orgId)
    .eq("business_unit_id", buId)
    .eq("fiscal_year", planFy);

  const committed = (plan ?? []).reduce((t: number, p: any) => t + committedBrokerage(p), 0);

  const ownCost = sumCost(await loadPlanCosts(supabase, orgId, planFy, buId), isOwn);

  const { data: basisPol } = await supabase
    .from("policies")
    .select("brokerage_amt")
    .eq("org_id", orgId)
    .eq("business_unit_id", buId)
    .eq("fiscal_year", basisFy);

  const lyBrok = (basisPol ?? []).reduce((s: number, p: any) => s + (Number(p.brokerage_amt) || 0), 0);
  const growthPct = lyBrok > 0 ? ((committed - lyBrok) / lyBrok) * 100 : 0;

  return {
    committedBrokerage: committed,
    ownCost,
    operatingProfit: committed - ownCost,
    growthPct,
    stance: stanceFromGrowth(growthPct),
    planLines: (plan ?? []).length,
  };
}
