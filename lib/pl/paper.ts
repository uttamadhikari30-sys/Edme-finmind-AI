/** Next year's Management P&L before and after the IRDAI consultation paper. The impact
 *  is what the verticals entered in AOP Builder, in rupees. */
import type { Vals } from "./head-structure";
import type { Books } from "./books";
import { isCommitted, paperImpact } from "@/lib/aop/economics";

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

/** An estimate is before the paper. An approved AOP is after it, because the verticals'
 *  plans are approved with the impact in them. So each side is reached from there. */
export function beforeAndAfter(plan: Vals, impact: PaperImpact, books?: Books, buIds?: string[]): { before: Vals; after: Vals } {
  const before = { ...plan }, after = { ...plan };
  for (const [id, d] of Object.entries(impact)) {
    if (buIds && !buIds.includes(id)) continue;
    const approved = !!books?.units.find((u) => u.id === id)?.next, to = approved ? before : after, sign = approved ? -1 : 1;
    to.NEW = (to.NEW ?? 0) + sign * d.fresh;
    to.RENEWAL = (to.RENEWAL ?? 0) + sign * d.renewal;
  }
  return { before, after };
}
