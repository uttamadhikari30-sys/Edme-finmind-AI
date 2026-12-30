import type { SupabaseClient } from "@supabase/supabase-js";
import { notReady } from "@/lib/supabase/message";

export type CloseStep = "ready" | "withdrawn" | "closed" | "reopened";
export type CloseMonth = {
  id: string; label: string; start: string; end: string; ended: boolean;
  /** ready: Finance has marked it for sign-off. */ state: "open" | "ready" | "closed";
  revenue: number; cost: number; /** Entries without a vertical. */ unassigned: number;
  /** Verticals with an AOP for the month and no revenue in it. */ missing: string[]; /** Why it cannot be closed yet. */ blocks: string[];
  /** This person marked it ready, so someone else signs it off. */ mine: boolean; /** The figures changed since it was marked ready. */ moved: boolean;
  history: { step: CloseStep; name: string | null; at: string; note: string | null; revenue: number; cost: number }[];
};
export type CloseStatus = { can_prepare: boolean; can_sign: boolean; months: CloseMonth[] };

/** Where the books of this year and the last stand. null until migration 028 is applied. */
export async function loadCloseStatus(supabase: SupabaseClient): Promise<CloseStatus | null> {
  const { data, error } = await supabase.rpc("fn_month_status");
  if (notReady(error)) return null;
  if (error) throw error;
  return data as CloseStatus | null;
}

/** The month whose books are next: the first that has ended and is not closed. */
export const nextToClose = (months: CloseMonth[]) => months.find((m) => m.ended && m.state !== "closed") ?? null;
/** The months a step on this one takes along: earlier ones when closing, later ones when reopening. */
export function alongWith(months: CloseMonth[], m: CloseMonth, step: CloseStep): CloseMonth[] {
  if (step === "reopened") return months.filter((x) => x.state === "closed" && x.start > m.start);
  if (step === "closed") return months.filter((x) => x.state !== "closed" && x.start < m.start);
  if (step === "ready") return months.filter((x) => x.start < m.start && (x.state === "open" || (x.state === "ready" && x.moved)));
  return [];
}
/** "Apr 2026" or "Apr 2026 to Nov 2026". */
export const spanOf = (list: { label: string }[]) => (list.length > 1 ? `${list[0].label} to ${list[list.length - 1].label}` : list[0]?.label ?? "");
