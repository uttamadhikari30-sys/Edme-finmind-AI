import { fyFor } from "@/lib/dept-costs/model";
import { istDate } from "@/lib/dept-costs/timeline";

type Month = { start_date: string; end_date: string; status?: string | null };

/** The months offered in a month list, oldest first: this April to March year and the ones
 *  before it. Next year's months exist earlier, for its AOP, and join on 1 April. */
export function monthChoices<T extends Month>(all: T[], today = istDate()): T[] {
  const y = Number(today.slice(0, 4)) - (today.slice(5, 7) < "04" ? 1 : 0);
  return all.filter((p) => p.start_date <= `${y + 1}-03-31`).sort((a, b) => a.start_date.localeCompare(b.start_date));
}
/** "FY 2026-27", for a month by its first day. */
export const yearOf = (start: string) => fyFor(0, new Date(`${start}T12:00:00Z`));
/** Its place in that year: April is 0. */
export const monthIndex = (date: string) => (Number(date.slice(5, 7)) + 8) % 12;
/** Months that follow one another, in words: "Nov 2026", "Nov and Dec 2026", "May to Nov 2026" or "Dec 2026 to Feb 2027". */
export function monthsInWords(labels: string[]): string {
  const from = labels[0] ?? "", to = labels.at(-1) ?? "", [m, y] = from.split(" ");
  return labels.length < 2 ? to : `${y === to.split(" ")[1] ? m : from} ${labels.length === 2 ? "and" : "to"} ${to}`;
}
/** The months of the list that have begun. */
export const begun = <T extends Month>(list: T[], today = istDate()): T[] => list.filter((p) => p.start_date <= today);
/** The month a form opens on: the latest one that has begun and is still open. */
export function startMonth<T extends Month>(list: T[], today = istDate()): T | undefined {
  const past = begun(list, today);
  return past.filter((p) => p.status !== "closed").at(-1) ?? past.at(-1) ?? list[0];
}
