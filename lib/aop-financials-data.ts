import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_OPENING, OPENING_KEYS, type Opening, type AopInputs } from "@/lib/aop-financials";
import { planYear } from "@/lib/aop/plan-year";
import { EMPTY_DETAIL, fetchAopDetails } from "@/lib/aop-details";
import { awaitsCost } from "@/lib/aop/status";
import { add, monthNote } from "@/lib/aop/months";
import { loadPhased } from "@/lib/aop/phased";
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
  /** Revenue and new hiring of the plans by month, April first, and the rules they follow in words. */
  weights: number[]; joiners: number[]; note: string;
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
// active verticals and its months (as on Board Review), and the opening balances.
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
  const isBH = role === "bh", { fy: planFy, basis: basisFy } = await planYear(supabase, orgId);

  const [details, bus, ver, opening, phased] = await Promise.all([
    fetchAopDetails(supabase, orgId, planFy, !isBH),
    supabase.from("business_units").select("id").eq("org_id", orgId).eq("is_active", true),
    supabase.from("aop_versions").select("status").eq("org_id", orgId).eq("fiscal_year", planFy).maybeSingle(),
    loadOpening(supabase, orgId, planFy),
    loadPhased(supabase, orgId, planFy),
  ]);
  for (const q of [bus, ver]) if (q.error) throw q.error;
  const version = ((ver.data as any)?.status ?? "draft") as AopSummary["version"];

  const plans = ((bus.data ?? []) as { id: string }[]).map((b) => details[b.id] ?? EMPTY_DETAIL);
  const sum = (f: (d: (typeof plans)[number]) => number) => plans.reduce((t, d) => t + f(d), 0);
  const aop: AopInputs = { revenue: sum((d) => d.brokerage), hiring: sum((d) => d.hiring), payroll: sum((d) => d.payroll), direct: sum((d) => d.ownCost - d.team - d.hiring), overhead: sum((d) => d.overhead - (d.payroll - d.team)) };

  const byMonth = (k: "revenue" | "joiners") => phased.units.reduce((t, u) => add(t, u[k]), Array(12).fill(0) as number[]);
  return {
    role, isBH, version, canEdit: version === "draft" && ["owner", "cfo", "ceo", "finance"].includes(role), planFy,
    aop, paper: sum((d) => d.paper), opening, weights: byMonth("revenue"), joiners: byMonth("joiners"), note: monthNote(basisFy, phased.split), uncosted: plans.filter(awaitsCost).length,
  };
}
