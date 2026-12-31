import type { SupabaseClient } from "@supabase/supabase-js";
import { addUp, expected, loadYear } from "@/lib/dashboard-year";
import type { Only } from "@/lib/supabase/rows";

/** What an AOP is measured against: the Latest Estimate of each vertical for the year before
 *  (`fy`; the current year when left out), the same figure the dashboard and the P&L show. */
export type Base = { revenue: number; cost: number };
export async function loadBase(supabase: SupabaseClient, orgId: string, only?: Only, fy?: string): Promise<{ of: (unit: string) => Base; total: Base }> {
  const year = await loadYear(supabase, orgId, only, fy), done = year.months.filter((m) => m.state === "done").length;
  const by = new Map(year.units.map((u) => { const t = addUp(expected([u], done)); return [u.id, { revenue: t.rev, cost: t.exp }]; }));
  const list = [...by.values()];
  return { of: (unit) => by.get(unit) ?? { revenue: 0, cost: 0 }, total: { revenue: list.reduce((t, b) => t + b.revenue, 0), cost: list.reduce((t, b) => t + b.cost, 0) } };
}

/** Growth of a plan on its base, in percent. null when there is nothing to measure it against. */
export const growthOn = (planned: number, base: number): number | null => (base > 0 ? ((planned - base) / base) * 100 : null);
