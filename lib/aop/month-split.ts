/**
 * The percentages by which next year's new business falls over its months. Finance, the CFO or the Owner enters them
 * in Monthly Phasing: one row for all verticals and, where wanted, a row of its own for a vertical.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { rowsOf } from "@/lib/supabase/rows";

/** Twelve percentages each, April first, that add up to 100. */
export type MonthSplit = {
  /** 0 until something is saved. */ version: number;
  /** For every vertical without a row of its own. */ all?: number[];
  own: Record<string, number[]>;
  /** Who saved them last, and when. */ by?: string | null; at?: string | null;
};
/** What the new business of a vertical follows; undefined where nothing is entered for it. */
export const splitFor = (s: MonthSplit | undefined, unit: string | null): number[] | undefined => (unit ? s?.own[unit] : undefined) ?? s?.all;

/** The percentages saved for a year. A Business Head or Managing Director receives those of their own verticals. */
export async function loadMonthSplit(supabase: SupabaseClient, orgId: string, fy: string): Promise<MonthSplit> {
  const rows = rowsOf<any>(await supabase.from("aop_month_splits").select("business_unit_id, pct, version, updated_name, updated_at").eq("org_id", orgId).eq("fiscal_year", fy)), out: MonthSplit = { version: 0, own: {} };
  for (const r of rows) {
    const pct = (r.pct as unknown[]).map(Number);
    if (r.business_unit_id) out.own[r.business_unit_id] = pct; else out.all = pct;
    Object.assign(out, { version: r.version, by: r.updated_name, at: r.updated_at });
  }
  return out;
}
