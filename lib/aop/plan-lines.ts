import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";

/** Every saved plan line of the company for a year, with what it takes to work
 *  out its brokerage. Reads past the 1,000-row limit of a single request. */
export const loadPlanLines = (supabase: SupabaseClient, orgId: string, fy: string) =>
  fetchAll<any>((from, to) =>
    supabase
      .from("aop_plan_lines")
      .select("id, business_unit_id, client_id, product_line_id, basis, included, planned_premium, brokerage_pct, irdai_pct, conversion_pct")
      .eq("org_id", orgId)
      .eq("fiscal_year", fy)
      .order("id")
      .range(from, to)
  );
