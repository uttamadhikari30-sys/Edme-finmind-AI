/** A submitted plan: closed for typing until it is sent back. */
export const IN_REVIEW = ["md_review", "submitted", "finance_updated", "approved"];
/** Past the Managing Director, or never needed one: counted in totals. */
export const CLEARED = ["submitted", "finance_updated", "approved"];

/** How a plan's standing is worded and coloured, the same on every page. */
export const PLAN_STATUS: Record<string, { label: string; pill: string }> = {
  not_submitted: { label: "Not submitted", pill: "pill-plain" },
  draft: { label: "Not submitted", pill: "pill-plain" },
  md_review: { label: "With Managing Director", pill: "pill-navy" },
  submitted: { label: "With Finance", pill: "pill-navy" },
  finance_updated: { label: "With CEO / CFO", pill: "pill-navy" },
  approved: { label: "Approved", pill: "pill-green" },
  changes_requested: { label: "Revision requested", pill: "pill-red" },
};
export const planStatus = (s: string | null | undefined) => PLAN_STATUS[s ?? "not_submitted"] ?? PLAN_STATUS.not_submitted;

/** A plan has its brokerage, and Finance has not added its mid office and support cost yet. */
export const awaitsCost = (d: { brokerage: number; costed: boolean }) => d.brokerage > 0 && !d.costed;
/** What an EBITDA of all plans leaves out while they are still being completed. The departments' part is in it. */
export const beforeCost = (n: number) => (n ? `Before the remaining mid office and support cost of ${n} vertical${n === 1 ? "" : "s"}` : "");

/** Where the growth of a plan stops being conservative, and where it becomes ambitious. In percent. */
export const GROWTH_STEPS = [5, 18] as const;
/** How ambitious a plan is, from its growth (stanceFromGrowth in economics.ts). */
export const GROWTH_PROFILE = {
  conservative: { label: "Conservative", why: `Less than ${GROWTH_STEPS[0]}% growth. The plan rests on keeping existing business.` },
  moderate: { label: "Moderate", why: `Growth of ${GROWTH_STEPS[0]}% to ${GROWTH_STEPS[1]}%, from renewals and measured new business.` },
  aggressive: { label: "Ambitious", why: `More than ${GROWTH_STEPS[1]}% growth. The plan depends on new business.` },
};
