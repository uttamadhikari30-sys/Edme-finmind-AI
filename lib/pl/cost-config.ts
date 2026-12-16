/**
 * Cost Config — the editable, DB-backed "single source of truth" for every
 * cost head, expressed as a % of total revenue, per profile (actual / plan).
 *
 * It overrides the hardcoded cost side of head-data's PCT map. Because every
 * P&L / cost view computes through getHeadValues(dataset, months, cost), a
 * single edit here flows to the MIS P&L, AOP management P&L, MoM, Cost Control,
 * the Excel exports and Aria — edit once, changes everywhere.
 *
 * Revenue & memo leaves (New / Renewal / Consultancy / Premium / GST) are never
 * part of this config, so the calibrated revenue / PBT demo is preserved until
 * a cost is deliberately changed.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { COST_LEAVES } from "./head-structure";
import { defaultCostPct, datasetForProfile, annualRevenue, type CostProfile, type CostOverride } from "./head-data";

export type { CostProfile, CostOverride } from "./head-data";
export { COST_LEAVES } from "./head-structure";

/** A complete config: both profiles, every cost leaf → % of revenue. */
export type CostConfig = { actual: Record<string, number>; plan: Record<string, number> };

/** The calibrated baseline (used as the fallback for any missing head). */
export function defaultCostConfig(): CostConfig {
  const base = defaultCostPct();
  return { actual: { ...base }, plan: { ...base } };
}

/**
 * Load the org's Cost Config from the DB, falling back to the calibrated
 * default for any head not yet stored. Always returns a complete config.
 */
export async function loadCostConfig(supabase: SupabaseClient, orgId: string): Promise<CostConfig> {
  const cfg = defaultCostConfig();
  try {
    const { data } = await supabase
      .from("cost_config")
      .select("profile, leaf_code, pct_of_rev")
      .eq("org_id", orgId);
    for (const row of (data ?? []) as { profile: CostProfile; leaf_code: string; pct_of_rev: number }[]) {
      if ((row.profile === "actual" || row.profile === "plan") && cfg[row.profile][row.leaf_code] != null) {
        cfg[row.profile][row.leaf_code] = Number(row.pct_of_rev) || 0;
      }
    }
  } catch {
    /* table missing or unreadable → calibrated default */
  }
  return cfg;
}

/** The config, as the CostOverride shape getHeadValues expects. */
export function asOverride(cfg: CostConfig): CostOverride {
  return cfg;
}

/** Company ₹ amount for a head = pct% of the profile's annual revenue. */
export function headRupees(profile: CostProfile, pct: number): number {
  return (annualRevenue(datasetForProfile(profile)) * pct) / 100;
}

/** Convert an edited company ₹ amount back to % of revenue for storage. */
export function rupeesToPct(profile: CostProfile, rupees: number): number {
  const base = annualRevenue(datasetForProfile(profile));
  return base > 0 ? (rupees / base) * 100 : 0;
}
