/** What a line of a plan brings in. Every AOP page uses this. */
export const AOP_CONV_THRESHOLD = 60; // new business counts only at ≥ 60% conversion

type Line = { planned_premium: any; brokerage_pct: any; irdai_pct?: any; conversion_pct: any; basis: any };
/** Renewals always count; new business only from the threshold up. */
export const isCommitted = (l: Pick<Line, "basis" | "conversion_pct">) => l.basis === "renewal" || Number(l.conversion_pct) >= AOP_CONV_THRESHOLD;
/** Brokerage on a plan line before the IRDAI consultation paper. */
export const brokerageBefore = (l: Line) => (Number(l.planned_premium) * Number(l.brokerage_pct)) / 100;
/** What the consultation paper adds to a line, or takes off it. */
export const paperImpact = (l: Line) => (brokerageBefore(l) * (Number(l.irdai_pct) || 0)) / 100;
/** Brokerage on a plan line, after the consultation paper. */
export const lineBrokerage = (l: Line) => brokerageBefore(l) + paperImpact(l);
/** What a plan line adds to committed brokerage. */
export const committedBrokerage = (l: Line) => (isCommitted(l) ? lineBrokerage(l) : 0);
