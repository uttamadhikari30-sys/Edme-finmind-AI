/**
 * The one Latest Estimate. Every page that looks past the last ended month reads it: the
 * dashboard outlook, the P&L, the Latest Estimate pages, and the figure next year's AOP is
 * measured against.
 *
 * A month that has ended is its actual. For a month still open, each vertical has
 *   revenue: what its Business Head entered for the month; otherwise the AOP of the month
 *            at the rate the vertical has achieved so far
 *   cost:    the AOP of the month at the rate the vertical has spent so far
 *   fees:    distribution fees follow revenue: the same part of it as in the AOP of the month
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

/** Twelve amounts each, April first. `typed` holds what the Business Head entered, null where nothing was. `fees` are the
 *  distribution fees in `exp`, and `planFees` those in `planExp`. */
export type Months = { rev: number[]; exp: number[]; planRev: number[]; planExp: number[]; typed?: (number | null)[]; fees?: number[]; planFees?: number[] };
const sum = (a: number[], to = a.length) => a.slice(0, to).reduce((t, v) => t + v, 0);

/** Distribution fees of an open month as a part of its revenue: as in its AOP, or as in the ended months where the AOP has none. */
export function feeShare(u: Pick<Months, "rev" | "planRev" | "fees" | "planFees">, done: number): (m: number) => number {
  const part = (f: number[] | undefined, r: number[], to: number) => { const all = sum(r, to); return f && all > 0 ? sum(f, to) / all : 0; };
  const aop = part(u.planFees, u.planRev, u.planRev.length), usual = aop || part(u.fees, u.rev, done);
  return (m) => (aop && u.planRev[m] > 0 ? u.planFees![m] / u.planRev[m] : usual);
}

/** Revenue and cost of one vertical for the full year: actual, then the estimate. */
export function estimateOf(u: Months, done: number): { rev: number[]; exp: number[]; fees: number[] } {
  const own = u.exp.map((v, i) => v - (u.fees?.[i] ?? 0)), planOwn = u.planExp.map((v, i) => v - (u.planFees?.[i] ?? 0)), part = feeShare(u, done);
  const pace = paceOf(sum(u.rev, done), sum(u.planRev, done), sum(u.planRev), done), cost = paceOf(sum(own, done), sum(planOwn, done), sum(planOwn), done);
  const rev = u.rev.map((v, i) => (i < done ? v : u.typed?.[i] ?? atPace(pace, u.planRev[i]))), fees = rev.map((v, i) => (i < done ? u.fees?.[i] ?? 0 : v * part(i)));
  return { rev, exp: u.exp.map((v, i) => (i < done ? v : atPace(cost, planOwn[i]) + fees[i])), fees };
}
