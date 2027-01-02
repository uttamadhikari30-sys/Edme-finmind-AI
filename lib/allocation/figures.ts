import type { SupabaseClient } from "@supabase/supabase-js";
import { fyFor } from "@/lib/dept-costs/model";
import { loadRegister } from "@/lib/pl/books";
import { ALL_MONTHS, aopRevenue, booksOf, closedMonths, scopedValues, type CostOverride } from "@/lib/pl/head-data";
import { computeHead, type Vals } from "@/lib/pl/head-structure";
import { rowsOf } from "@/lib/supabase/rows";
import { SHARED_COSTS, sum, type Base, type Figure, type Figures } from "./effect";
import { DRIVERS, volumeColumns, type Purpose, type Splits, type VolumeRow } from "./model";
import { fyOf } from "./server";

/** Employee Benefits, as in private.allocation_shares. */
const EB = ["GMC", "GPA", "GTL", "GTLI", "EB"];
const totalOf = (by: Record<string, number>) => sum(Object.values(by));

/** What a rule book is looked at in: the AOP in hand for its year, and MIS for the months that have ended. */
export const viewOf = (purpose: Purpose, cost: CostOverride) => (purpose === "aop" ? { dataset: "aop_plan" as const, months: ALL_MONTHS } : { dataset: "mis_actual" as const, months: closedMonths(cost) });

/** The P&L of every vertical, taken apart so that any rule can be put in. A vertical's cost is `own`, and its share of
 *  `shared`: the same figure as its P&L shows once the rule is stored. */
export function baseOf(cost: CostOverride, ids: string[], purpose: Purpose = "aop"): Base {
  const { dataset, months } = viewOf(purpose, cost);
  const look = (split: Splits["aop"], of: string[]): Vals[] => { const c = { ...cost, splits: { ...cost.splits, [purpose]: split } }; return of.map((id) => computeHead(scopedValues(dataset, months, c, [id]))); };
  const all = (to: string): Splits["aop"] => { const by = { [to]: 1 }; return { mid: { pay: by, other: by }, support: { pay: by, other: by } }; };
  const four = (v: Vals) => SHARED_COSTS.map((k) => sum(k.heads.map((h) => v[h])));
  const now = look(cost.splits?.[purpose], ids), plain = look(undefined, ids), own = look(all(""), ids).map(four), whole = ids.length ? four(look(all(ids[0]), [ids[0]])[0]) : [0, 0, 0, 0];
  return {
    units: ids.map((id, i) => ({ id, revenue: now[i].REV_TOTAL, fees: now[i].FEES, cm1: now[i].CM1, now: four(now[i]), plain: four(plain[i]), own: own[i] })),
    shared: whole.map((v, t) => v - (own[0]?.[t] ?? 0)),
  };
}

/** What every driver goes by, whether a rule uses it or not: the volumes of its year, for the AOP those of the year before
 *  until there are some, and what the platform holds itself. The same figures as private.allocation_shares finds in the
 *  database (migration 029), and AOP Revenue from the plans. A driver without any is left out. */
export async function loadFigures(supabase: SupabaseClient, orgId: string, cost: CostOverride, volumes: VolumeRow[], active: string[], purpose: Purpose = "aop"): Promise<Figures> {
  const [register, products] = await Promise.all([loadRegister(supabase, orgId), supabase.from("product_lines").select("id, code").eq("org_id", orgId)]);
  const since = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10), policies = register.filter((p) => p.business_unit_id && p.inception_date > since);
  const eb = new Set(rowsOf<{ id: string; code: string }>(products as any).filter((p) => EB.includes(p.code)).map((p) => p.id)), out: Figures = {};
  const put = (id: string, f: Figure) => { if (totalOf(f.by) > 0) out[id] = f; };
  const add = (v: (p: any) => number) => { const t: Record<string, number> = {}; for (const p of policies) t[p.business_unit_id] = (t[p.business_unit_id] ?? 0) + v(p); return t; };
  const earned = add((p) => Number(p.brokerage_amt) || 0), benefits = add((p) => (eb.has(p.product_line_id) ? Number(p.brokerage_amt) || 0 : 0)), part = (id: string) => (earned[id] ? benefits[id] / earned[id] : 0);
  const revenue = Object.fromEntries((booksOf("mis_actual", cost)?.units ?? []).flatMap((u) => (u.id ? [[u.id, Math.max(0, u.share)]] : []))) as Record<string, number>, times = (f: (id: string) => number) => Object.fromEntries(Object.entries(revenue).map(([id, v]) => [id, v * f(id)]));

  put("aop_revenue", { by: aopRevenue(cost)[purpose] ?? {} });
  put("revenue", { by: revenue });
  put("eb_revenue", { by: times(part) });
  put("non_eb_revenue", { by: times((id) => 1 - part(id)) });
  put("premium", { by: add((p) => Number(p.premium) || 0) });
  put("policies", { by: add(() => 1) });
  put("clients", { by: Object.fromEntries([...new Set(policies.map((p) => p.business_unit_id))].map((id) => [id, new Set(policies.filter((p) => p.business_unit_id === id && p.client_id).map((p) => p.client_id)).size])) });
  put("equal", { by: Object.fromEntries(active.map((id) => [id, 1])) });
  for (const d of DRIVERS) for (const fy of d.auto ? [] : purpose === "aop" ? [fyOf("aop"), fyFor(0)] : [fyOf("mis")]) {
    const keys = volumeColumns(d.id).map((c) => c.key), rows = volumes.filter((v) => v.fiscal_year === fy && keys.includes(v.driver)), by: Record<string, number> = {}, bands: Record<string, number[]> = {};
    for (const r of rows) { by[r.business_unit_id] = (by[r.business_unit_id] ?? 0) + r.value; (bands[r.business_unit_id] ??= keys.map(() => 0))[keys.indexOf(r.driver)] = r.value; }
    if (out[d.id] || !(totalOf(by) > 0)) continue;
    put(d.id, { by, ...(d.id === "claims_count" && { bands }), ...(fy !== fyOf(purpose) && { earlier: true }), ...(rows.some((r) => r.demo) && { demo: true }) });
  }
  return out;
}
