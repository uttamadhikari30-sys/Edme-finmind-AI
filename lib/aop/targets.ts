/** The company target of an AOP, its split over the verticals, and what each vertical has to
 *  win to reach its share: target = renewals + consultation paper + new business. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { paperPct } from "@/lib/aop/paper-caps";
import { loadRegister } from "@/lib/pl/books";
import { notReady } from "@/lib/supabase/message";

export type TargetHeader = { revenue: number; ebitda: number; version: number; /** null: a draft the Business Heads do not see. */ issuedAt: string | null; issuedName: string | null };
export type Targets = {
  /** False until migration 028 is applied. */ ready: boolean;
  /** null when none is saved, and for a Business Head, who sees only their own vertical. */ header: TargetHeader | null;
  /** By vertical, issued or not. */ saved: Map<string, number>;
  /** What a vertical has been asked to reach; null until it is issued. */ of: (unit: string) => number | null;
};

export async function loadTargets(supabase: SupabaseClient, orgId: string, fy: string): Promise<Targets> {
  const [h, l] = await Promise.all([
    supabase.from("aop_targets").select("revenue, ebitda, version, issued_at, issued_name").eq("org_id", orgId).eq("fiscal_year", fy).maybeSingle(),
    supabase.from("aop_target_lines").select("business_unit_id, revenue").eq("org_id", orgId).eq("fiscal_year", fy),
  ]);
  if (notReady(h.error) || notReady(l.error)) return { ready: false, header: null, saved: new Map(), of: () => null };
  if (h.error) throw h.error;
  if (l.error) throw l.error;
  const t = h.data as any, saved = new Map(((l.data as any[]) ?? []).map((r) => [r.business_unit_id as string, Number(r.revenue) || 0]));
  const header: TargetHeader | null = t && { revenue: Number(t.revenue), ebitda: Number(t.ebitda), version: t.version, issuedAt: t.issued_at, issuedName: t.issued_name };
  return { ready: true, header, saved, of: (unit) => (header && !header.issuedAt ? null : saved.get(unit) ?? null) };
}

/** How far a plan is below its target, in rupees. Less than 0.1% is rounding, not a gap. */
export const shortOf = (target: number | null, planned: number) => (target && target - planned > target * 0.001 ? target - planned : 0);

/** Of the brokerage of a vertical's policies: the part expected to renew, and what the
 *  consultation paper takes off that part. Both are shares of the whole, 0 to 1. */
export type Keep = { kept: number; paper: number };
type Policy = { business_unit_id: string | null; client_id: string | null; premium: unknown; brokerage_amt: unknown; renewal_status?: string | null; renewal_probability?: unknown; product_lines?: { code: string } | null };
export function keepOf(policies: Policy[]): Map<string, Keep> {
  const by = new Map<string, { all: number; kept: number; paper: number }>();
  for (const p of policies) {
    const brokerage = Number(p.brokerage_amt) || 0, premium = Number(p.premium) || 0;
    if (!p.business_unit_id || brokerage <= 0) continue;
    const c = by.get(p.business_unit_id) ?? { all: 0, kept: 0, paper: 0 };
    const chance = p.renewal_status === "lost" ? 0 : p.renewal_status === "renewed" ? 1 : Math.max(0, Math.min(1, (Number(p.renewal_probability ?? 70) || 0) / 100));
    const cut = premium > 0 ? paperPct({ product: p.product_lines?.code ?? "", basis: "renewal", planned_premium: premium, brokerage_pct: (brokerage / premium) * 100, client_id: p.client_id ?? "" }) : 0;
    c.all += brokerage; c.kept += brokerage * chance; c.paper += (brokerage * chance * cut) / 100;
    by.set(p.business_unit_id, c);
  }
  return new Map([...by].map(([unit, c]) => [unit, { kept: c.kept / c.all, paper: c.paper / c.all }]));
}
export const loadKeep = async (supabase: SupabaseClient, orgId: string) => keepOf(await loadRegister(supabase, orgId, undefined, ", renewal_status, renewal_probability, product_lines(code)"));

/** What a target is made of. New business is what is left once renewals and the paper are counted. */
export function bridgeOf(target: number, estimate: number, keep: Keep | undefined): { renewals: number; paper: number; fresh: number } | null {
  if (!keep || estimate <= 0) return null;
  const renewals = estimate * keep.kept, paper = estimate * keep.paper;
  return { renewals, paper, fresh: Math.max(0, target - renewals - paper) };
}

/** An amount split by weight, in steps, so that the parts add up to it exactly. */
export function spread(amount: number, weights: number[], step = 1e5): number[] {
  const all = weights.reduce((t, w) => t + Math.max(0, w), 0), w = weights.map((x) => (all > 0 ? Math.max(0, x) / all : 1 / weights.length));
  const parts = w.map((x) => Math.floor((amount * x) / step) * step), first = w.indexOf(Math.max(...w));
  if (parts.length) parts[first] += amount - parts.reduce((t, p) => t + p, 0);
  return parts;
}
