/**
 * How next year's AOP falls over its months. Every page that shows it by month follows these
 * rules, for a saved plan (lib/aop/phasing.ts) and for the estimate of what has not been
 * entered (lib/pl/head-data.ts):
 *
 *   Renewals       in the month the policies are due for renewal
 *   New business   as this year's revenue AOP falls
 *   Cost           the same every month
 */
import { monthIndex } from "@/lib/month-list";

/** The same in every month. */
export const EVEN: number[] = Array(12).fill(1);
export const totalOf = (a: number[]) => a.reduce((t, v) => t + v, 0);
export const add = (a: number[], b: number[]) => a.map((v, i) => v + b[i]);
/** The first pattern that says something, else the same in every month. */
export const pattern = (...tries: (number[] | undefined)[]) => tries.find((w) => w?.some((v) => v > 0)) ?? EVEN;
/** An amount divided over the months of a pattern. */
export const spread = (amount: number, by: number[]) => { const w = by.map((v) => Math.max(0, v)), t = totalOf(w); return w.map((v) => (amount * v) / t); };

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
export const monthNote = (basis: string) => `Renewals fall in the month the policies are due for renewal, new business follows the months of the ${basis} AOP, and cost is the same every month.`;
