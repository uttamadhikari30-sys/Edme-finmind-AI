/** Variance accountability: a vertical below its AOP by more than the limit has to
 *  explain it and commit to a recovery. The database decides who is short, who may
 *  see it and who acts next (migration 023); this only names things for the screen. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { unitLabel } from "@/lib/scope";

export type State = "ok" | "awaiting" | "explain" | "running" | "md_review" | "cfo_review" | "accepted" | "returned";
export type VarianceUnit = {
  id: string; name: string; has_head: boolean; md: string | null; own: boolean; led: boolean;
  revenue: number; revenue_aop: number; ebitda: number; ebitda_aop: number; on_sample: boolean;
  measure: "revenue" | "ebitda" | null; response_id: string | null; state: State;
};
/** Brokerage as recorded on submission; renewed, lost and gone follow the policy register. */
export type NamedClient = { id: string; name: string; policies: number; expiry: string; amount: number; renewed: number; lost: number; /** No longer in the register. */ gone: number };
export type VarianceResponse = {
  id: string; unit: string; name: string; month: string; month_end: string; measure: "revenue" | "ebitda"; gap: number; on_sample: boolean;
  cause: string; reason: string; action: string; amount: number; by: string | null; recovered: number | null; reached: boolean; status: State;
  submitted_name: string | null; submitted_at: string; md_name: string | null; md_at: string | null; cfo_name: string | null; cfo_at: string | null; note: string | null; note_name: string | null;
  /** The clients the recovery will come from (migration 024). */ clients?: NamedClient[];
};
export type VarianceBoard = {
  limit: number; days: number; all: boolean; can_set: boolean; can_cfo: boolean; is_owner: boolean; today: string;
  month: { label: string; end: string; due: string } | null; months: { label: string; end: string }[]; units: VarianceUnit[]; responses: VarianceResponse[];
};

export const CAUSES: Record<string, string> = {
  client_loss: "Client loss", renewal_delay: "Renewals delayed", new_business_delay: "New business delayed", rate_change: "Premium or commission rate change",
  booking_timing: "Timing of booking", cost_overrun: "Cost above AOP", other: "Other",
};
export const STATES: Record<State, { label: string; pill: string }> = {
  ok: { label: "Within limit", pill: "pill-green" }, awaiting: { label: "Figures awaited", pill: "pill-navy" }, explain: { label: "Explanation required", pill: "pill-red" },
  returned: { label: "Returned", pill: "pill-red" }, md_review: { label: "With the Managing Director", pill: "pill-gold" }, cfo_review: { label: "With the CFO", pill: "pill-gold" },
  accepted: { label: "Accepted", pill: "pill-green" }, running: { label: "Recovery in progress", pill: "pill-navy" },
};
export const MEASURE = { revenue: "Revenue", ebitda: "EBITDA" } as const;

export const gapOf = (u: VarianceUnit, m = u.measure) => (m === "ebitda" ? u.ebitda_aop - u.ebitda : u.revenue_aop - u.revenue);
/** Percentage above (+) or below (−) AOP; null when the AOP is not above zero. */
export const variancePct = (actual: number, aop: number) => (aop > 0 ? ((actual - aop) / aop) * 100 : null);

export type Result = "met" | "part" | "missed" | "open";
/** How an accepted commitment turned out. Within one rupee counts as recovered. */
export function resultOf(r: VarianceResponse): Result {
  if (!r.reached) return "open";
  const got = r.recovered ?? 0;
  return got >= r.amount - 1 ? "met" : got > 0 ? "part" : "missed";
}
export const RESULTS: Record<Result, { label: string; pill: string }> = {
  met: { label: "Recovered", pill: "pill-green" }, part: { label: "Partly recovered", pill: "pill-gold" }, missed: { label: "Not recovered", pill: "pill-red" }, open: { label: "In progress", pill: "pill-navy" },
};

export type ClientResult = "renewed" | "lost" | "gone" | "part" | "part_lost" | "open";
export function clientResult(c: NamedClient): ClientResult {
  const whole = c.amount - 1; // within one rupee
  return c.renewed >= whole ? "renewed" : c.lost >= whole ? "lost" : c.gone >= whole ? "gone" : c.renewed > 0 ? "part" : c.lost > 0 ? "part_lost" : "open";
}
export const CLIENT_RESULTS: Record<ClientResult, { label: string; pill: string }> = {
  renewed: { label: "Renewed", pill: "pill-green" }, part: { label: "Partly renewed", pill: "pill-gold" }, part_lost: { label: "Partly lost", pill: "pill-red" },
  lost: { label: "Lost", pill: "pill-red" }, open: { label: "Renewal open", pill: "pill-navy" }, gone: { label: "Not in the policy register", pill: "pill-navy" },
};

/** Null when the person has no company access. The board names the verticals; their codes are read beside it, and a
 *  name stands alone where its code cannot be read. */
export async function readVariance(supabase: SupabaseClient): Promise<VarianceBoard | null> {
  const [{ data, error }, units] = await Promise.all([supabase.rpc("fn_variance_board"), supabase.from("business_units").select("id, code")]);
  if (error) throw error;
  const board = data as VarianceBoard | null, codes = new Map(((units.data as any[]) ?? []).map((u) => [u.id as string, u.code as string]));
  const named = (id: string, name: string) => unitLabel({ name, code: codes.get(id) });
  return board && { ...board, units: board.units.map((u) => ({ ...u, name: named(u.id, u.name) })), responses: board.responses.map((r) => ({ ...r, name: named(r.unit, r.name) })) };
}
/** For the task list, which every page shows and which stands without it. */
export const loadVariance = (supabase: SupabaseClient) => readVariance(supabase).catch((e) => { console.error("variance board", e); return null; });

/** Whose move it is, for this person. */
export function pendingFor(b: VarianceBoard) {
  return {
    explain: b.units.filter((u) => u.own && (u.state === "explain" || u.state === "returned")),
    asMd: b.units.filter((u) => u.led && u.state === "md_review"),
    asCfo: b.can_cfo ? b.units.filter((u) => u.state === "cfo_review") : [],
    open: b.all ? b.units.filter((u) => u.state === "explain" || u.state === "returned") : [],
  };
}
