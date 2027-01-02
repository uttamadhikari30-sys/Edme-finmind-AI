import { growthOn } from "@/lib/aop/base";
import { awaitsCost } from "@/lib/aop/status";
import type { PlanRow } from "@/lib/aop/summary";

/**
 * The one set of AOP scenarios and the one way they change the plan. Scenario Analysis, the
 * Scenario Presentation and the Board Presentation all start here, so a scenario shows the same
 * EBITDA on each of them. The saved plan is never changed.
 */

/** Changes to the plan in percent. irdai is the consultation paper's effect on brokerage. */
export type Drivers = { rev: number; irdai: number; cost: number; overhead: number };
export const NO_CHANGE: Drivers = { rev: 0, irdai: 0, cost: 0, overhead: 0 };

export type ScenarioKey = "cons" | "base" | "mod" | "aggr";
export type Scenario = { key: ScenarioKey; label: string; d: Drivers };
export const SCENARIOS: Scenario[] = [
  { key: "cons", label: "Conservative", d: { rev: -8, irdai: -2, cost: 2, overhead: 2 } },
  { key: "base", label: "Base plan", d: NO_CHANGE },
  { key: "mod", label: "Moderate", d: { rev: 6, irdai: 0, cost: 4, overhead: 3 } },
  { key: "aggr", label: "Ambitious", d: { rev: 15, irdai: 1, cost: 8, overhead: 6 } },
];
export const scenarioOf = (key: unknown): Scenario => SCENARIOS.find((s) => s.key === key) ?? SCENARIOS[1];

const both = (a: number, b: number) => ((1 + a / 100) * (1 + b / 100) - 1) * 100;
/** A scenario with a further change to all brokerage and to all cost. */
export const withLevers = (d: Drivers, brokerage: number, cost: number): Drivers => ({ rev: both(d.rev, brokerage), irdai: d.irdai, cost: both(d.cost, cost), overhead: both(d.overhead, cost) });

const signed = (v: number) => `${v > 0 ? "+" : "−"}${Math.abs(v)}%`;
/** Which scenario is on view, in words. null for the plan as saved. */
export function scenarioText(s: Scenario, brokerage = 0, cost = 0): string | null {
  const moves = [brokerage && `brokerage ${signed(brokerage)}`, cost && `cost ${signed(cost)}`].filter(Boolean).join(" and ");
  if (s.key === "base" && !moves) return null;
  return `${s.key === "base" ? "Base plan" : `${s.label} scenario`}${moves ? `, ${moves}` : ""}`;
}
/** What a scenario assumes, in words. */
export function assumes(d: Drivers): string {
  const parts = [["Brokerage", d.rev], ["consultation paper", d.irdai], ["own cost", d.cost], ["mid office and support", d.overhead]].filter(([, v]) => v !== 0).map(([k, v]) => `${k} ${signed(v as number)}`);
  return parts.length ? parts.join(", ").replace(/^./, (c) => c.toUpperCase()) : "The plan as saved";
}

export type Figures = {
  /** Committed brokerage. */ revenue: number; /** Distribution fees of Retail. They follow its brokerage. */ fees: number; ownCost: number; midOffice: number; support: number; overhead: number; cost: number;
  /** Contribution Margin 1. */ cm1: number; /** Contribution Margin 2. */ cm2: number; ebitda: number; /** EBITDA margin in percent. */ margin: number;
  /** This year's Latest Estimate of the verticals that have a plan. */ base: number; growth: number | null;
};
export type ScenarioRow = Figures & { id: string; code: string; name: string };

function figures(revenue: number, fees: number, ownCost: number, midOffice: number, support: number, base: number): Figures {
  const overhead = midOffice + support, cm1 = revenue - fees - ownCost, ebitda = cm1 - overhead;
  return { revenue, fees, ownCost, midOffice, support, overhead, cost: fees + ownCost + overhead, cm1, cm2: cm1 - midOffice, ebitda, margin: revenue > 0 ? (ebitda / revenue) * 100 : 0, base, growth: revenue > 0 ? growthOn(revenue, base) : null };
}

/** Every vertical and the company under a scenario. With NO_CHANGE it is the plan of Board Review.
 *  uncosted: plans still without mid office and support cost, which EBITDA is before. */
export function underScenario(plan: PlanRow[], d: Drivers = NO_CHANGE): { rows: ScenarioRow[]; total: Figures; uncosted: number } {
  const rev = (1 + d.rev / 100) * (1 + d.irdai / 100), own = 1 + d.cost / 100, over = 1 + d.overhead / 100;
  const rows = plan.map((r) => ({ id: r.id, code: r.code, name: r.name, ...figures(r.revenue * rev, r.fees * rev, r.ownCost * own, r.midOffice * over, r.support * over, r.revenue > 0 ? r.base : 0) }));
  const sum = (k: "revenue" | "fees" | "ownCost" | "midOffice" | "support" | "base") => rows.reduce((t, r) => t + r[k], 0);
  return { rows, total: figures(sum("revenue"), sum("fees"), sum("ownCost"), sum("midOffice"), sum("support"), sum("base")), uncosted: plan.filter((r) => awaitsCost({ brokerage: r.revenue, costed: r.costed })).length };
}
