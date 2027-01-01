/**
 * How next year's AOP falls over its months. Every page that shows it by month follows these
 * rules, for a saved plan (lib/aop/phasing.ts) and for the estimate of what has not been
 * entered (lib/pl/head-data.ts):
 *
 *   Renewals       in the month the policies are due for renewal
 *   New business   by the percentages in Monthly Phasing (lib/aop/month-split.ts); until they are
 *                  entered, as this year's revenue AOP falls
 *   New joiners    from the month they join
 *   Other cost     the same every month
 */
import { monthIndex } from "@/lib/month-list";
import type { MonthSplit } from "@/lib/aop/month-split";

/** The months of a year as their place in it: April is 1, March is 12. */
export const MONTH_NAMES = ["April", "May", "June", "July", "August", "September", "October", "November", "December", "January", "February", "March"];

/** The same in every month. */
export const EVEN: number[] = Array(12).fill(1);
export const totalOf = (a: number[]) => a.reduce((t, v) => t + v, 0);
export const add = (a: number[], b: number[]) => a.map((v, i) => v + b[i]);
/** The first pattern that says something, else the same in every month. */
export const pattern = (...tries: (number[] | undefined)[]) => tries.find((w) => w?.some((v) => v > 0)) ?? EVEN;
/** An amount divided over the months of a pattern. */
export const spread = (amount: number, by: number[]) => { const w = by.map((v) => Math.max(0, v)), t = totalOf(w); return w.map((v) => (amount * v) / t); };
/** From a month on (April is 1) and nothing before it, as a new joiner costs. */
export const since = (start: number): number[] => EVEN.map((v, i) => (i + 1 >= start ? v : 0));
/** A pattern as percentages with two decimals that add up to exactly 100. */
export function asPct(by: number[]): number[] {
  const exact = spread(10000, pattern(by)), out = exact.map(Math.floor), next = exact.map((v, i) => ({ i, rest: v - out[i] })).sort((a, b) => b.rest - a.rest || a.i - b.i);
  for (const { i } of next.slice(0, 10000 - totalOf(out))) out[i]++;
  return out.map((v) => v / 100);
}
/** What percentages add up to, without the noise of binary fractions. */
export const sumPct = (pct: number[]) => Math.round(totalOf(pct) * 100) / 100;

export type Due = { inception_date?: string | null; expiry_date?: string | null; renewal_status?: string | null };
/** The month a policy is due for renewal (April is 0): that of the day after it expires, or of the day it began where
 *  no expiry is recorded. null for a policy marked as lost, which does not renew, and for one without dates. */
export function dueMonth(p: Due): number | null {
  if (p.renewal_status === "lost") return null;
  const day = p.expiry_date ? new Date(Date.parse(p.expiry_date) + 864e5).toISOString() : p.inception_date;
  return day ? monthIndex(day) : null;
}
/** What the policies of each vertical earn, by the month they are due for renewal. */
export function renewalMonths(policies: (Due & { business_unit_id: string | null; brokerage_amt?: unknown })[]): Map<string, number[]> {
  const by = new Map<string, number[]>();
  for (const p of policies) {
    const m = dueMonth(p), v = Number(p.brokerage_amt) || 0;
    if (!p.business_unit_id || m === null || v <= 0) continue;
    if (!by.has(p.business_unit_id)) by.set(p.business_unit_id, Array(12).fill(0));
    by.get(p.business_unit_id)![m] += v;
  }
  return by;
}

/** These rules in words, for the note under a table. `basis` is this year, as in "FY 2026-27". */
export function monthNote(basis: string, split?: Pick<MonthSplit, "all" | "own">): string {
  const entered = "the percentages in Monthly Phasing", usual = `the months of the ${basis} AOP`, some = Object.keys(split?.own ?? {}).length > 0;
  return `Renewals fall in the month the policies are due for renewal, new business follows ${split?.all ? entered : some ? `${entered} where they are entered and ${usual} elsewhere` : usual}, a new joiner counts from the joining month, and other cost is the same every month.`;
}
