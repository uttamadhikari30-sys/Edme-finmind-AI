import type { SupabaseClient } from "@supabase/supabase-js";
import { istDate } from "@/lib/dept-costs/timeline";
import { SETUP_028 } from "@/lib/setup";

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

/** Whether the figures of these months can still change. Empty until months can be closed. */
export const standingOf = (ended: { status?: string | null }[]) => (!SETUP_028 || !ended.length ? "" : ended.every((p) => p.status === "closed") ? "Final" : "Provisional");

type Line = { chart_of_accounts: { account_type: string }; journal_entries: { period_id: string } };
/** The months that have both revenue and cost among these ledger lines. */
export function postedIn(lines: Line[]): Set<string> {
  const rev = new Set<string>(), cost = new Set<string>();
  for (const l of lines) (l.chart_of_accounts.account_type === "revenue" ? rev : l.chart_of_accounts.account_type === "expense" ? cost : null)?.add(l.journal_entries.period_id);
  return new Set([...rev].filter((p) => cost.has(p)));
}
/** The same for the whole company, whoever asks: a Business Head cannot read the other verticals'
 *  ledger. null until migration 028 is applied; the caller's own ledger lines then decide. */
export async function postedMonths(supabase: SupabaseClient): Promise<Set<string> | null> {
  const { data, error } = await supabase.rpc("fn_posted_months");
  return error || !Array.isArray(data) ? null : new Set(data as string[]);
}

/** The rule above, for a page or a route that does not read the ledger itself. */
export async function loadMonths(supabase: SupabaseClient, orgId: string, fy?: string) {
  const [{ data, error }, posted] = await Promise.all([supabase.from("fiscal_periods").select("id, period_label, start_date, end_date, status").eq("org_id", orgId), postedMonths(supabase)]);
  if (error) throw error;
  const all = (data ?? []) as P[];
  if (posted) return yearToDate(all, undefined, posted, fy);
  const { ended } = yearToDate(all, undefined, undefined, fy);
  const has = async (period: string, type: "revenue" | "expense") => {
    const { data: found, error: failed } = await supabase.from("journal_entry_lines").select("id, chart_of_accounts!inner(account_type), journal_entries!inner(status, org_id, period_id)")
      .eq("journal_entries.org_id", orgId).eq("journal_entries.status", "posted").eq("journal_entries.period_id", period).eq("chart_of_accounts.account_type", type).limit(1);
    if (failed) throw failed;
    return !!found?.length;
  };
  // The newest month that has both; usually the first one asked.
  for (const p of [...ended].reverse()) if ((await Promise.all([has(p.id, "revenue"), has(p.id, "expense")])).every(Boolean)) return yearToDate(all, undefined, new Set([p.id]), fy);
  return yearToDate(all, undefined, new Set(), fy);
}
