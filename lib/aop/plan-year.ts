import type { SupabaseClient } from "@supabase/supabase-js";
import { fyFor } from "@/lib/dept-costs/model";

/** The year some years after (or before) another: "FY 2027-28" and -1 give "FY 2026-27". */
export const yearBeside = (fy: string, by: number) => { const y = Number(fy.slice(3, 7)) + by; return `FY ${y}-${String(y + 1).slice(2)}`; };
/** The twelve months of a year: "Apr 2026" to "Mar 2027". */
export const monthNames = (fy: string): string[] => ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"].map((m, i) => `${m} ${Number(fy.slice(3, 7)) + (i > 8 ? 1 : 0)}`);

/** The whole AOP of a year is frozen or approved for the Board: no plan, cost or decision in it can change until Board Review reopens it. */
export async function aopLocked(supabase: SupabaseClient, orgId: string, fy: string): Promise<boolean> {
  const { data, error } = await supabase.from("aop_versions").select("status").eq("org_id", orgId).eq("fiscal_year", fy).maybeSingle();
  if (error) throw error;
  return ["frozen", "approved"].includes((data as any)?.status);
}

export type PlanYear = { /** The year being planned. */ fy: string; /** The year before, which it is measured against. */ basis: string; /** It has begun already. */ begun: boolean };

/**
 * The AOP in hand: the year of the newest submission cycle, until the cycle of the next one is
 * opened. Without a cycle it is next year. An AOP not approved by 31 March therefore stays on
 * every AOP page in April, measured against the year that has just ended.
 */
export async function planYear(supabase: SupabaseClient, orgId: string): Promise<PlanYear> {
  const now = fyFor(0), next = fyFor(1), { data, error } = await supabase.from("aop_cycles").select("fiscal_year").eq("org_id", orgId).in("fiscal_year", [now, next]);
  if (error) throw error;
  const opened = ((data as { fiscal_year: string }[] | null) ?? []).map((c) => c.fiscal_year), fy = opened.includes(now) && !opened.includes(next) ? now : next;
  return { fy, basis: yearBeside(fy, -1), begun: fy === now };
}
