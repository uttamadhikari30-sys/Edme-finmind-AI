import type { SupabaseClient } from "@supabase/supabase-js";
import { EMPTY_DETAIL, fetchAopDetails, type AopDetail } from "@/lib/aop-details";
import { growthOn, loadBase, type Base } from "@/lib/aop/base";
import { awaitsCost } from "@/lib/aop/status";
import { yearBeside } from "@/lib/aop/plan-year";
import { loadTargets, type TargetHeader } from "@/lib/aop/targets";

/** One vertical's AOP. Every Board page reads its figures here, so they always agree. */
export type PlanRow = {
  id: string; code: string; name: string;
  /** Where the plan stands: aop_submissions.status, or not_submitted. */ status: string;
  /** Committed brokerage, after the consultation paper. */ revenue: number; /** Distribution fees of a Retail vertical, which come off it. */ fees: number;
  ownCost: number; midOffice: number; support: number; overhead: number; /** Finance has added its part of the last three. */ costed: boolean; profit: number; clientCount: number;
  /** Latest Estimate revenue of the year before. */ base: number;
  growth: number | null;
  /** The revenue it was asked to plan for; null until targets are issued. */ target: number | null;
  /** Why the Business Head planned below it. */ gapNote: string | null;
};
export type AopSummary = {
  rows: PlanRow[]; details: Record<string, AopDetail>;
  /** draft, frozen or approved. */ version: "draft" | "frozen" | "approved";
  /** The verticals added together. base counts only those with a plan, so growth compares like with like. */
  total: { revenue: number; fees: number; ownCost: number; overhead: number; /** All three. */ cost: number; profit: number; margin: number; base: number; growth: number | null; planned: number;
    /** Plans still without mid office and support cost: profit is before it. */ uncosted: number };
  /** The company target; null until it is issued. */ target: TargetHeader | null;
  /** The same for the whole company, with its cost. */ estimate: Base;
};

export async function loadAopSummary(supabase: SupabaseClient, orgId: string, planFy: string): Promise<AopSummary> {
  const [bus, subs, ver, details, base, targets] = await Promise.all([
    supabase.from("business_units").select("id, code, name").eq("org_id", orgId).eq("is_active", true).order("code"),
    supabase.from("aop_submissions").select("*").eq("org_id", orgId).eq("fiscal_year", planFy),
    supabase.from("aop_versions").select("status").eq("org_id", orgId).eq("fiscal_year", planFy).maybeSingle(),
    fetchAopDetails(supabase, orgId, planFy),
    loadBase(supabase, orgId, undefined, yearBeside(planFy, -1)),
    loadTargets(supabase, orgId, planFy),
  ]);
  for (const q of [bus, subs, ver]) if (q.error) throw q.error;
  const sub = new Map<string, any>(((subs.data as any[]) ?? []).map((s) => [s.business_unit_id, s]));
  const rows = ((bus.data as any[]) ?? []).map((b): PlanRow => {
    const d = details[b.id] ?? EMPTY_DETAIL, had = base.of(b.id).revenue;
    return {
      id: b.id, code: b.code, name: b.name, status: sub.get(b.id)?.status ?? "not_submitted",
      revenue: d.brokerage, fees: d.fees, ownCost: d.ownCost, midOffice: d.midOffice, support: d.support, overhead: d.overhead, costed: d.costed, profit: d.profit, clientCount: d.clientCount,
      base: had, growth: d.brokerage > 0 ? growthOn(d.brokerage, had) : null,
      target: targets.of(b.id), gapNote: sub.get(b.id)?.gap_note ?? null,
    };
  });
  const sum = (f: (r: PlanRow) => number) => rows.reduce((t, r) => t + f(r), 0), with_ = rows.filter((r) => r.revenue > 0);
  const revenue = sum((r) => r.revenue), fees = sum((r) => r.fees), ownCost = sum((r) => r.ownCost), overhead = sum((r) => r.overhead), cost = fees + ownCost + overhead, profit = revenue - cost, had = with_.reduce((t, r) => t + r.base, 0);
  return {
    rows, details, version: ((ver.data as any)?.status ?? "draft") as AopSummary["version"],
    total: { revenue, fees, ownCost, overhead, cost, profit, margin: revenue > 0 ? (profit / revenue) * 100 : 0, base: had, growth: revenue > 0 ? growthOn(revenue, had) : null, planned: with_.length, uncosted: rows.filter((r) => awaitsCost({ brokerage: r.revenue, costed: r.costed })).length },
    target: targets.header?.issuedAt ? targets.header : null, estimate: base.total,
  };
}
