/** Month-on-Month: what the page adds up from the accounts and verticals in scope. */
import type { UnitYear, YearMonth } from "@/lib/dashboard-year";
import { payTotal, variablePay, type PayBasis, type Tier, type VariablePay } from "@/lib/vpb/tiers";

/** One ledger account, twelve months of actual and AOP. parts: administrative cost as Direct, Mid Office and Support;
 *  null in a month that Finance has not frozen. */
export type MomAccount = { code: string; name: string; type: "revenue" | "expense"; actual: number[]; aop: number[]; parts?: { name: string; actual: (number | null)[] }[] };

const over = (v: number[], at: number[]) => at.reduce((t, i) => t + v[i], 0);
/** The posted months: the only ones that count to date. */
export const doneMonths = (months: YearMonth[]) => months.flatMap((m, i) => (m.state === "done" ? [i] : []));

/** Year to date, actual and AOP for the same months. */
export function momTotals(accounts: MomAccount[], months: YearMonth[]) {
  const at = doneMonths(months), sum = (type: MomAccount["type"], side: "actual" | "aop") => accounts.filter((a) => a.type === type).reduce((t, a) => t + over(a[side], at), 0);
  return { months: at.length, revenue: sum("revenue", "actual"), expense: sum("expense", "actual"), revAOP: sum("revenue", "aop"), expAOP: sum("expense", "aop") };
}

/** Variable pay over some months: each vertical by its own tier, and the total of them. */
export function payOver(units: UnitYear[], at: number[], tiers: Tier[]) {
  const basis = units.map((u): PayBasis => ({ revenue: over(u.rev, at), expense: over(u.exp, at), revAOP: over(u.planRev, at), expAOP: over(u.planExp, at) }));
  const each: VariablePay[] = basis.map((b) => variablePay(b, tiers)), sum = (k: keyof PayBasis) => basis.reduce((t, b) => t + b[k], 0);
  return { revenue: sum("revenue"), expense: sum("expense"), revAOP: sum("revAOP"), expAOP: sum("expAOP"), ...payTotal(each), /** The tier, for one vertical only. */ one: each.length === 1 ? each[0] : null };
}
