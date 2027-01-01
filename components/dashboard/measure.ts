import { ebitda, planEbitda, share, type Totals } from "@/lib/dashboard-year";

/** The five figures of the dashboard. The one that is chosen is in the chart and in the list of verticals. */
export type Look = "rev" | "exp" | "ebitda" | "margin" | "year";
export type Measure = { name: string; now: (t: Totals) => number; plan: (t: Totals) => number; /** Below the AOP is good. */ lower?: boolean; /** A per cent, compared in points. */ points?: boolean };
export const MEASURE: Record<Look, Measure> = {
  rev: { name: "Revenue", now: (t) => t.rev, plan: (t) => t.planRev },
  exp: { name: "Cost", now: (t) => t.exp, plan: (t) => t.planExp, lower: true },
  ebitda: { name: "EBITDA", now: ebitda, plan: planEbitda },
  margin: { name: "EBITDA margin", now: (t) => share(ebitda(t), t.rev), plan: (t) => share(planEbitda(t), t.planRev), points: true },
  year: { name: "Revenue", now: (t) => t.rev, plan: (t) => t.planRev },
};
export const LOOKS = Object.keys(MEASURE) as Look[];
/** The name inside a sentence: "revenue", but "EBITDA". */
export const inside = (m: Measure) => (m.name.startsWith("EBITDA") ? m.name : m.name.toLowerCase());
export type Mode = "actual" | "running" | "plan";

/** A per cent with one decimal. */
export const percent = (v: number) => `${v <= -0.05 ? "−" : ""}${Math.abs(v).toFixed(1)}%`;
/** A variance with its sign. What rounds to zero has none. */
export const withSign = (v: number, shown: string) => `${/[1-9]/.test(shown) ? (v > 0 ? "+" : "−") : ""}${shown}`;
/** Green for a variance that helps and red for one that does not; neither for one that rounds to zero. */
export const toneOf = (m: Measure, gap: number, shown: string) => (!/[1-9]/.test(shown) ? "text-ink-muted" : (m.lower ? gap < 0 : gap > 0) ? "text-edgreen" : "text-edred");
export const quiet = "rounded-lg border border-[var(--border)] px-3 py-1.5 text-[12.5px] font-semibold text-navy hover:border-navy";
