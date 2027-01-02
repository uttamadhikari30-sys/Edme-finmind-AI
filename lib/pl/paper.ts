/** Next year's AOP P&L before and after the IRDAI consultation paper. The impact
 *  is what the verticals entered in AOP Builder, in rupees. */
import type { Vals } from "./head-structure";
import type { Books } from "./books";
import { isCommitted, paperImpact } from "@/lib/aop/brokerage";
import { totalOf } from "@/lib/aop/months";

export type PaperImpact = Record<string, { fresh: number; renewal: number }>;

export function impactByUnit(lines: any[]): PaperImpact {
  const out: PaperImpact = {};
  for (const l of lines) {
    if (!isCommitted(l)) continue;
    const v = paperImpact(l);
    if (!v) continue;
    (out[l.business_unit_id] ??= { fresh: 0, renewal: 0 })[l.basis === "new" ? "fresh" : "renewal"] += v;
  }
  return out;
}

/** An estimate is before the paper. A saved plan is after it, because the verticals plan
 *  with the impact in it. So each side is reached from there. Distribution fees move with the revenue they are paid on. */
export function beforeAndAfter(plan: Vals, impact: PaperImpact, books?: Books, buIds?: string[]): { before: Vals; after: Vals } {
  const before = { ...plan }, after = { ...plan };
  for (const [id, d] of Object.entries(impact)) {
    if (buIds && !buIds.includes(id)) continue;
    const unit = books?.units.find((u) => u.id === id), plan = unit?.next, sold = plan ? totalOf(plan.revenue) : 0, to = plan ? before : after, sign = plan ? -1 : 1;
    to.NEW = (to.NEW ?? 0) + sign * d.fresh;
    to.RENEWAL = (to.RENEWAL ?? 0) + sign * d.renewal;
    to.FEES = (to.FEES ?? 0) + sign * (d.fresh + d.renewal) * (plan && sold > 0 ? totalOf(plan.fees) / sold : unit?.feeRate ?? 0);
  }
  return { before, after };
}
