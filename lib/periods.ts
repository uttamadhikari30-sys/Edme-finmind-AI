import { istDate } from "@/lib/dept-costs/timeline";

type P = { id: string; period_label: string; start_date: string; end_date: string };

/**
 * The one rule for "year to date": the months of the current April to March year that
 * have ended. The month in progress is left out, so an actual is never compared
 * with a full month of plan while the month is still running.
 */
export function yearToDate<T extends P>(all: T[], today = istDate()) {
  const y = Number(today.slice(0, 4)) - (today.slice(5, 7) < "04" ? 1 : 0);
  const year = all.filter((p) => p.start_date >= `${y}-04-01` && p.start_date <= `${y + 1}-03-31`).sort((a, b) => a.start_date.localeCompare(b.start_date));
  const ended = year.filter((p) => p.end_date < today);
  const current = year.find((p) => p.start_date <= today && p.end_date >= today);
  const label = ended.length > 1 ? `${ended[0].period_label} to ${ended[ended.length - 1].period_label}` : ended[0]?.period_label ?? "no month has ended yet";
  return { year, ended, endedIds: new Set(ended.map((p) => p.id)), current, label };
}
