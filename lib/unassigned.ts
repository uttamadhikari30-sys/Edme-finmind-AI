import type { Perf } from "@/lib/performance";
import { scopedValues, type CostOverride, type Dataset } from "@/lib/pl/head-data";

export const UNASSIGNED = "Not assigned to a vertical";
const FIELDS: (keyof Perf)[] = ["revenue", "expense", "revAOP", "expAOP", "fyRevAOP", "fyExpAOP"];

/** The company less the verticals a table lists: what was posted or planned without one.
 *  With this row the table adds up to the company. null when there is nothing, to the rupee. */
export function unassigned(perf: { company: Perf; of: (unit: string) => Perf }, units: string[]): Perf | null {
  const left = Object.fromEntries(FIELDS.map((k) => [k, units.reduce((t, id) => t - perf.of(id)[k], perf.company[k])])) as Perf;
  return FIELDS.some((k) => Math.abs(left[k]) >= 1) ? left : null;
}

/** The same for the heads of the contribution-margin P&L. */
export function unassignedHeads(dataset: Dataset, months: number[], cost: CostOverride | undefined, units: string[]): Record<string, number> | null {
  const all = scopedValues(dataset, months, cost), own = scopedValues(dataset, months, cost, units);
  const left = Object.fromEntries(Object.entries(all).map(([k, v]) => [k, v - (own[k] ?? 0)]));
  return Object.values(left).some((v) => Math.abs(v) >= 1) ? left : null;
}
