import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_OPENING, OPENING_KEYS, type Opening, type AopInputs } from "@/lib/aop-financials";
import { planYear } from "@/lib/aop/plan-year";
import { EMPTY_DETAIL, fetchAopDetails } from "@/lib/aop-details";
import { awaitsCost } from "@/lib/aop/status";
import { loadMonths } from "@/lib/periods";
import type { AopSummary } from "@/lib/aop/summary";

export type AopFinancialsData = {
  role: string;
  isBH: boolean;
  canEdit: boolean;
  /** draft, frozen or approved. */
  version: AopSummary["version"];
  planFy: string;
  aop: AopInputs;
  /** Part of revenue that comes from the consultation paper. */
  paper: number;
  opening: Opening;
  weights: number[];
  /** Plans still without mid office and support cost. */
  uncosted: number;
};

/** The opening balance sheet of a year. A failed read is an error, never a sheet of zeros. */
export async function loadOpening(supabase: SupabaseClient, orgId: string, fy: string): Promise<Opening> {
  const { data, error } = await supabase.from("aop_opening_balances").select("*").eq("org_id", orgId).eq("fiscal_year", fy).maybeSingle();
  if (error) throw error;
  const opening: Opening = { ...DEFAULT_OPENING };
  if (data) for (const k of OPENING_KEYS) if ((data as any)[k] != null) opening[k] = Number((data as any)[k]);
  return opening;
}

// Shared loader for the AOP P&L / Balance Sheet / Cash Flow pages: the plan of the
// active verticals (as on Board Review), the opening balances and the monthly weights.
export async function loadAopFinancials(): Promise<AopFinancialsData | null> {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: member, error: unread } = (await supabase
    .from("org_members").select("org_id, role").eq("user_id", user?.id ?? "").limit(1).maybeSingle()) as
    { data: { org_id: string; role: string } | null; error: any };
  if (unread) throw unread;
  if (!member) return null;
  const role = (member.role || "").toLowerCase();
  const orgId = member.org_id;
  const isBH = role === "bh", { fy: planFy, basis } = await planYear(supabase, orgId);

  const [details, bus, ver, opening, monthly, months] = await Promise.all([
    fetchAopDetails(supabase, orgId, planFy, !isBH),
    supabase.from("business_units").select("id").eq("org_id", orgId).eq("is_active", true),
    supabase.from("aop_versions").select("status").eq("org_id", orgId).eq("fiscal_year", planFy).maybeSingle(),
    loadOpening(supabase, orgId, planFy),
    supabase.rpc("fn_monthly_pl", { p_org_id: orgId }),
    loadMonths(supabase, orgId, basis),
  ]);
  for (const q of [bus, ver, monthly]) if (q.error) throw q.error;
  const version = ((ver.data as any)?.status ?? "draft") as AopSummary["version"];

  const plans = ((bus.data ?? []) as { id: string }[]).map((b) => details[b.id] ?? EMPTY_DETAIL);
  const sum = (f: (d: (typeof plans)[number]) => number) => plans.reduce((t, d) => t + f(d), 0);
  const hiring = sum((d) => d.hiring);
  const aop: AopInputs = { revenue: sum((d) => d.brokerage), hiring, direct: sum((d) => d.ownCost) - hiring, overhead: sum((d) => d.overhead) };

  return {
    role, isBH, version, canEdit: version === "draft" && ["owner", "cfo", "ceo", "finance"].includes(role), planFy,
    aop, paper: sum((d) => d.paper), opening, weights: phasing((monthly.data ?? []) as any[], months.ended), uncosted: plans.filter(awaitsCost).length,
  };
}

/** The plan runs through its year like this year's posted months. A month not posted yet takes
 *  their average. `revenue` holds every month there is, of any year. */
export function phasing(revenue: { period_id: string; revenue: number | string }[], posted: { id: string; start_date: string }[]): number[] {
  const of = new Map(revenue.map((m) => [m.period_id, Number(m.revenue) || 0]));
  const known = new Map(posted.map((p) => [(Number(p.start_date.slice(5, 7)) + 8) % 12, of.get(p.id) ?? 0])); // April is 0
  const good = [...known.values()].filter((v) => v > 0), average = good.length ? good.reduce((t, v) => t + v, 0) / good.length : 1;
  return Array.from({ length: 12 }, (_, i) => { const v = known.get(i) ?? 0; return v > 0 ? v : average; });
}
