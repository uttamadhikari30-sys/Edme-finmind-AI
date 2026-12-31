import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { ofUnits, type Only } from "@/lib/supabase/rows";

/** Every saved plan line of the company or of some verticals for a year, with what it takes to
 *  work out its brokerage and its months. Reads past the 1,000-row limit of a single request. */
export const loadPlanLines = (supabase: SupabaseClient, orgId: string, fy: string, only?: Only) =>
  fetchAll<any>((from, to) => {
    const q = supabase
      .from("aop_plan_lines")
      .select("id, business_unit_id, client_id, product_line_id, basis, included, planned_premium, brokerage_pct, irdai_pct, conversion_pct, ytd_actual, est_dec, est_jan, est_feb, est_mar")
      .eq("org_id", orgId)
      .eq("fiscal_year", fy);
    return ofUnits(q, only).order("id").range(from, to);
  });
