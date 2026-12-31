import type { SupabaseClient } from "@supabase/supabase-js";
import { istDate } from "@/lib/dept-costs/timeline";
import { rowsOf } from "@/lib/supabase/rows";

type P = { id: string; period_label: string; start_date: string; end_date: string; status?: string | null };

/**
 * The one rule for "year to date": the months of the current April to March year up to
 * the last one that has ended and has its revenue and cost posted. A month still running,
 * or one whose books are still being entered, is left out, so an actual is never
 * compared with a full month of AOP before it is complete. The variance review follows
 * the same rule in the database (migration 023).
 *
 * `posted` holds the months with revenue and cost in the ledger. Without it, a month counts
 * as soon as it has ended. `fy` asks for another year than the current one.
 */
export function yearToDate<T extends P>(all: T[], today = istDate(), posted?: Set<string>, fy?: string) {
  const y = fy ? Number(fy.slice(3, 7)) : Number(today.slice(0, 4)) - (today.slice(5, 7) < "04" ? 1 : 0);
  const year = all.filter((p) => p.start_date >= `${y}-04-01` && p.start_date <= `${y + 1}-03-31`).sort((a, b) => a.start_date.localeCompare(b.start_date));
  const past = year.filter((p) => p.end_date < today), last = posted ? past.reduce((at, p, i) => (posted.has(p.id) || p.status === "closed" ? i : at), -1) : past.length - 1;
  const ended = past.slice(0, last + 1);
  const current = year.find((p) => p.start_date <= today && p.end_date >= today);
  const label = ended.length > 1 ? `${ended[0].period_label} to ${ended[ended.length - 1].period_label}` : ended[0]?.period_label ?? (past.length ? "no month has been posted yet" : "no month has ended yet");
  return { year, ended, endedIds: new Set(ended.map((p) => p.id)), /** Ended, but not posted yet. */ waiting: past.slice(last + 1), current, label };
}

/** Whether the figures of these months can still change. Empty while none has ended. */
export const standingOf = (ended: { status?: string | null }[]) => (!ended.length ? "" : ended.every((p) => p.status === "closed") ? "Final" : "Provisional");

/** The months that have both revenue and cost in the ledger, for the whole company, whoever asks:
 *  a Business Head cannot read the other verticals' entries. */
export async function postedMonths(supabase: SupabaseClient): Promise<Set<string>> {
  const { data, error } = await supabase.rpc("fn_posted_months");
  if (error) throw error;
  return new Set((data as string[] | null) ?? []);
}

/** The rule above, for a page or a route that does not read the ledger itself. */
export async function loadMonths(supabase: SupabaseClient, orgId: string, fy?: string) {
  const [periods, posted] = await Promise.all([supabase.from("fiscal_periods").select("id, period_label, start_date, end_date, status").eq("org_id", orgId), postedMonths(supabase)]);
  return yearToDate(rowsOf<P>(periods), undefined, posted, fy);
}
