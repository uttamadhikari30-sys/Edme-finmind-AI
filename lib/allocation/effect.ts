/** What a way of sharing Mid Office and Support cost does to the AOP of each vertical. Pure: lib/allocation/figures.ts takes
 *  the P&L apart and reads what the drivers go by. */
import { DEFAULT_BAND_WEIGHTS, STANDARD_POOLS, type Basis, type Category, type Part, type Pool, type StoredPool } from "./model";

/** The four kinds of cost that reach the verticals by a rule, and their lines in the P&L. */
export type SharedCost = { category: Category; part: Part; label: string; heads: string[] };
export const SHARED_COSTS: SharedCost[] = [
  { category: "mid", part: "pay", label: "Mid Office Payroll", heads: ["MO_PAY"] },
  { category: "mid", part: "other", label: "Mid Office Non Payroll", heads: ["MO_NONPAY"] },
  { category: "support", part: "pay", label: "Support & Common Payroll", heads: ["CC_MGMT", "CC_SUP"] },
  { category: "support", part: "other", label: "Support & Common Non Payroll", heads: ["CC_NONPAY"] },
];
export const sum = (a: number[]) => a.reduce((t, v) => t + v, 0);

/** A vertical's AOP for the year, in rupees; the lists hold one amount for each of the four kinds. */
export type VerticalBase = { id: string; revenue: number; fees: number; cm1: number; /** In the P&L as it stands. */ now: number[]; /** Without an allocation rule. */ plain: number[]; /** Its own by whatever method: shared by a fixed percentage rule, or frozen. */ own: number[] };
export type Base = { units: VerticalBase[]; /** What the method shares, of each kind. */ shared: number[] };

/** What a driver goes by, for each vertical. Claims are kept by size, and weighted in the pool. `earlier`: of the year before
 *  the AOP. `demo`: made up, until Finance enters the real figures. */
export type Figure = { by: Record<string, number>; bands?: Record<string, number[]>; earlier?: boolean; demo?: boolean };
/** Every driver that has figures. */
export type Figures = Record<string, Figure>;

/** Each vertical's share of a pool by the rules of private.allocation_shares in the database (migration 029): of two drivers
 *  only those with figures count, and without any it is actual revenue. */
export function shareBy(p: Omit<Pool, "name" | "part" | "pool_pct">, figures: Figures): { by: Record<string, number>; basis: Basis } {
  const slots = (p.driver2 === null ? [{ d: p.driver, mix: 100 }] : [{ d: p.driver, mix: p.mix_pct }, { d: p.driver2, mix: 100 - p.mix_pct }]).map(({ d, mix }) => {
    const f = figures[d], of = f?.bands ? Object.fromEntries(Object.entries(f.bands).map(([id, n]) => [id, sum(n.map((v, i) => v * p.band_weights[i]))])) : f?.by ?? {}, all = sum(Object.values(of));
    return { mix, of, all, earlier: !!f?.earlier };
  });
  const live = slots.filter((s) => s.all > 0), mix = sum(live.map((s) => s.mix)), out: Record<string, number> = {};
  for (const s of mix > 0 ? live : []) for (const [id, v] of Object.entries(s.of)) out[id] = (out[id] ?? 0) + ((v / s.all) * s.mix) / mix;
  if (!(mix > 0)) { const r = figures.revenue?.by ?? {}, all = sum(Object.values(r)); return { by: Object.fromEntries(Object.entries(r).map(([id, v]) => [id, v / all])), basis: "revenue" }; }
  return { by: out, basis: live.filter((s) => s.mix > 0).length < slots.filter((s) => s.mix > 0).length ? "partial" : live.some((s) => s.earlier) ? "current" : "ready" };
}

/** How a kind of cost is shared: by one driver or two, or by the cost pools of the Rule Engine. */
export type Way = Omit<Pool, "name" | "part" | "pool_pct">;
export const POOLS = "pools";
export const byDriver = (driver: string): Way => ({ driver, driver2: null, mix_pct: 100, band_weights: DEFAULT_BAND_WEIGHTS });
const wayIn = ({ driver, driver2, mix_pct, band_weights }: Way): Way => ({ driver, driver2, mix_pct, band_weights });
export const sameWay = (a: Way, b: Way) => JSON.stringify(wayIn(a)) === JSON.stringify(wayIn(b));
const stored = (k: SharedCost, pools: StoredPool[]) => pools.filter((p) => p.purpose === "aop" && p.cost_category === k.category && (!p.part || p.part === k.part));
/** The cost pools of a kind of cost; the standard ones where one method has taken their place. */
export function poolsOf(k: SharedCost, pools: StoredPool[]): Pool[] {
  const own = stored(k, pools);
  return own.length > 1 ? own.map((p) => ({ name: p.name, part: null, pool_pct: p.pool_pct, ...wayIn(p) })) : STANDARD_POOLS[k.category];
}
/** How the stored rule shares a kind of cost. */
export function wayOf(k: SharedCost, pools: StoredPool[]): Way {
  const own = stored(k, pools);
  return own.length === 1 ? wayIn(own[0]) : byDriver(own.length ? POOLS : "revenue");
}
const WEAKEST: Basis[] = ["revenue", "partial", "current", "ready"];
/** Each vertical's share of a kind of cost by a way. */
export function shareOfWay(k: SharedCost, way: Way, pools: StoredPool[], figures: Figures): { by: Record<string, number>; basis: Basis } {
  if (way.driver !== POOLS) return shareBy(way, figures);
  const parts = poolsOf(k, pools).map((p) => ({ part: p.pool_pct / 100, ...shareBy(p, figures) })), by: Record<string, number> = {};
  for (const p of parts) for (const [id, v] of Object.entries(p.by)) by[id] = (by[id] ?? 0) + v * p.part;
  return { by, basis: WEAKEST.find((b) => parts.some((p) => p.basis === b)) ?? "ready" };
}
/** The pools to store for an office: one rule where payroll and non payroll are shared alike. `ways` as in SHARED_COSTS. */
export function ruleOf(category: Category, ways: Way[], pools: StoredPool[]): Pool[] {
  const lists = SHARED_COSTS.flatMap((k, i): Pool[][] => (k.category !== category ? [] : [ways[i].driver === POOLS ? poolsOf(k, pools) : [{ name: "All cost", part: null, pool_pct: 100, ...wayIn(ways[i]) }]]));
  return JSON.stringify(lists[0]) === JSON.stringify(lists[1]) ? lists[0] : lists.flatMap((l, i) => l.map((p) => ({ ...p, part: (["pay", "other"] as Part[])[i] })));
}
/** Every vertical's cost of each kind, by its shares. */
export const costBy = (base: Base, shares: Record<string, number>[]): number[][] => base.units.map((u) => base.shared.map((v, t) => u.own[t] + v * (shares[t][u.id] ?? 0)));
