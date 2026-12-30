/** Variable pay, worked out in one place. The Variable Pay page, Vertical Performance and
 *  Month-on-Month all use this, so a Business Head is in the same tier on each of them. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { rowsOf } from "@/lib/supabase/rows";

export type Tier = { id: string; label: string; min_pct: number; max_pct: number; vpb_pct: number; tone: string; priority: number; is_active: boolean };

/** The variable pay pool, as a percentage of revenue. */
export const POOL_PCT = 4.2;

/** Used only until the company has saved tiers of its own. */
export const STANDARD_TIERS: Tier[] = ([["Stretch 125%", 110, 9999, 125, "purple"], ["Above Target 100%", 100, 110, 100, "green"], ["On Target 75%", 90, 100, 75, "gold"], ["Threshold 50%", 80, 90, 50, "gold"], ["Below Threshold", 0, 80, 0, "red"]] as const)
  .map(([label, min_pct, max_pct, vpb_pct, tone], i) => ({ id: `standard-${i + 1}`, label, min_pct, max_pct, vpb_pct, tone, priority: i + 1, is_active: true }));
/** Below the lowest tier, and for a vertical without an AOP: nothing is earned. */
const NONE: Tier = { id: "none", label: "Below threshold", min_pct: 0, max_pct: 0, vpb_pct: 0, tone: "red", priority: 0, is_active: true };
const NO_AOP: Tier = { ...NONE, id: "no-aop", label: "No AOP", tone: "navy" };

/** The tiers as saved on the Variable Pay page. */
export async function loadTiers(supabase: SupabaseClient, orgId: string): Promise<Tier[]> {
  const rows = rowsOf(await supabase.from("vpb_tiers").select("id, label, min_pct, max_pct, vpb_pct, tone, priority, is_active").eq("org_id", orgId).order("priority"));
  return rows.map((t: any) => ({ ...t, min_pct: Number(t.min_pct), max_pct: Number(t.max_pct), vpb_pct: Number(t.vpb_pct) }));
}

/** Actual and AOP of the same months, posted ones only. */
export type PayBasis = { revenue: number; expense: number; revAOP: number; expAOP: number };
export type VariablePay = {
  ebitda: number; ebitdaAOP: number;
  revPct: number; ebitdaPct: number;
  /** The average of the two: it decides the tier. */
  avgPct: number;
  tier: Tier; pool: number; earned: number; remaining: number;
  next: Tier | null; /** Percentage points to the next tier. */ gap: number;
};

/** Variable pay of one vertical. The tier is the highest active one its average reaches; above the highest, the highest applies. */
export function variablePay(p: PayBasis, saved: Tier[]): VariablePay {
  const tiers = (saved.length ? saved : STANDARD_TIERS).filter((t) => t.is_active).sort((a, b) => b.min_pct - a.min_pct);
  const ebitda = p.revenue - p.expense, ebitdaAOP = p.revAOP - p.expAOP, planned = p.revAOP > 0;
  const revPct = planned ? (p.revenue / p.revAOP) * 100 : 0, ebitdaPct = ebitdaAOP > 0 ? (ebitda / ebitdaAOP) * 100 : 0, avgPct = (revPct + ebitdaPct) / 2;
  const tier = planned ? tiers.find((t) => avgPct >= t.min_pct) ?? NONE : NO_AOP, pool = Math.max(0, p.revenue) * (POOL_PCT / 100), earned = pool * (tier.vpb_pct / 100);
  const next = planned ? tiers.filter((t) => t.min_pct > avgPct).at(-1) ?? null : null;
  return { ebitda, ebitdaAOP, revPct, ebitdaPct, avgPct, tier, pool, earned, remaining: pool - earned, next, gap: next ? next.min_pct - avgPct : 0 };
}

/** The company is its verticals added together: each has its own tier, so there is none for the whole. */
export function payTotal(list: Pick<VariablePay, "pool" | "earned" | "tier">[]) {
  const pool = list.reduce((t, x) => t + x.pool, 0), earned = list.reduce((t, x) => t + x.earned, 0);
  return { pool, earned, remaining: pool - earned, earning: list.filter((x) => x.tier.vpb_pct > 0).length, of: list.length };
}
