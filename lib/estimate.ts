/**
 * The one Latest Estimate. Every page that looks past the last ended month reads it: the
 * dashboard outlook, the P&L, the Latest Estimate pages, and the figure next year's AOP is
 * measured against.
 *
 * A month that has ended is its actual. For a month still open, each vertical has
 *   revenue: what its Business Head entered for the month; otherwise the AOP of the month
 *            at the rate the vertical has achieved so far
 *   cost:    the AOP of the month at the rate the vertical has spent so far
 * The company is its verticals added together, so a total always equals its parts.
 */

/** The same in a line, for the Rule Engine. */
export const ESTIMATE_NOTE = "A month that has ended is its actual. An open month is what its Business Head entered, or its AOP at the rate achieved so far";

/** A month as a Business Head enters it. */
export type LeEntry = { premium: number; brokerage_pct: number; conversion_pct: number; pipeline: number };
/** Expected premium, and the pipeline at its conversion, at the brokerage rate. */
export const enteredRevenue = (e: LeEntry) => (((Number(e.premium) || 0) + ((Number(e.pipeline) || 0) * (Number(e.conversion_pct) || 0)) / 100) * (Number(e.brokerage_pct) || 0)) / 100;

/** How the open months run: at a rate of their AOP, or at a level amount a month where the AOP is no guide. */
export type Pace = { rate: number } | { level: number };
/** Beyond three times its AOP, the AOP says nothing about the months ahead. */
const MOST = 3;

/** From the months that have ended: actual and AOP to date, and the AOP of the full year. */
export function paceOf(actual: number, aop: number, aopYear: number, done: number): Pace {
  if (!done) return { rate: 1 };
  if (aopYear <= 0) return { level: actual / done };
  if (aop <= 0) return { rate: 1 }; // its AOP starts later in the year
  const rate = actual / aop;
  return rate > MOST ? { level: actual / done } : { rate: Math.max(0, rate) };
}
export const atPace = (p: Pace, aop: number) => ("rate" in p ? aop * p.rate : p.level);

/** Twelve amounts each, April first. `typed` holds what the Business Head entered, null where nothing was. */
export type Months = { rev: number[]; exp: number[]; planRev: number[]; planExp: number[]; typed?: (number | null)[] };
const sum = (a: number[], to = a.length) => a.slice(0, to).reduce((t, v) => t + v, 0);

/** Revenue and cost of one vertical for the full year: actual, then the estimate. */
export function estimateOf(u: Months, done: number): { rev: number[]; exp: number[] } {
  const rev = paceOf(sum(u.rev, done), sum(u.planRev, done), sum(u.planRev), done), exp = paceOf(sum(u.exp, done), sum(u.planExp, done), sum(u.planExp), done);
  return {
    rev: u.rev.map((v, i) => (i < done ? v : u.typed?.[i] ?? atPace(rev, u.planRev[i]))),
    exp: u.exp.map((v, i) => (i < done ? v : atPace(exp, u.planExp[i]))),
  };
}
