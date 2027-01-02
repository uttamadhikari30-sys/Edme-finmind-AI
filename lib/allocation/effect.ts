/** What a way of sharing Mid Office and Support cost does to the P&L of each vertical, and how a rule is put together. Pure:
 *  lib/allocation/figures.ts takes the P&L apart and reads what the drivers go by. */
import { BOOKED, DEFAULT_BAND_WEIGHTS, DRIVERS, driverLabel, hasRule, NO_RULE, RECOMMENDED, slice, wayFrom, type Category, type Part, type Pool, type Purpose, type Slice, type StoredPool, type Way } from "./model";

/** The four kinds of cost that reach the verticals by a rule, and their lines in the P&L. */
export type SharedCost = { category: Category; part: Part; label: string; heads: string[] };
export const SHARED_COSTS: SharedCost[] = [
  { category: "mid", part: "pay", label: "Mid Office Payroll", heads: ["MO_PAY"] },
  { category: "mid", part: "other", label: "Mid Office Non Payroll", heads: ["MO_NONPAY"] },
  { category: "support", part: "pay", label: "Support & Common Payroll", heads: ["CC_MGMT", "CC_SUP"] },
  { category: "support", part: "other", label: "Support & Common Non Payroll", heads: ["CC_NONPAY"] },
];
export const sum = (a: number[]) => a.reduce((t, v) => t + v, 0);

/** A vertical's P&L of the period, in rupees; the lists hold one amount for each of the four kinds. */
export type VerticalBase = { id: string; revenue: number; fees: number; cm1: number; /** In the P&L as it stands. */ now: number[]; /** Without an allocation rule. */ plain: number[]; /** Its own by whatever method: shared by a fixed percentage rule, or frozen. */ own: number[] };
export type Base = { units: VerticalBase[]; /** What a rule shares, of each kind. */ shared: number[] };

/** What a driver goes by, for each vertical. Claims are kept by size, and weighed in the rule. `earlier`: of the year before
 *  the AOP. `demo`: made up, until Finance enters the real figures. */
export type Figure = { by: Record<string, number>; bands?: Record<string, number[]>; earlier?: boolean; demo?: boolean };
/** Every driver that has figures. */
export type Figures = Record<string, Figure>;

/** All that is needed to choose how shared cost is divided, and to show what that does. */
export type Sharing = {
  purpose: Purpose; fy: string; /** The months of the amounts, in words. */ period: string; units: { id: string; code: string; name: string; is_active: boolean }[]; /** In the order of `units`. */ base: Base; figures: Figures;
  /** The rule as it is stored, of this rule book. */ pools: StoredPool[]; /** What each kind of cost is made of. */ heads: { kind: number; name: string; amount: number }[];
  /** The shared cost is saved with the verticals: no rule moves it. */ frozen: boolean; /** Fixed percentages are in use, which share the Support cost that is entered before any driver does. */ fixed: boolean; /** When MIS can begin with the same rules; empty once it can. */ misFrom: string; canEdit: boolean;
  /** This login may not read what the drivers go by, so it sees the rules and not their effect. */ rulesOnly: boolean;
};

/** What a driver of a rule goes by: its volumes, or Actual Revenue as long as it has none. */
export function weighed(s: Slice, figures: Figures): { by: Record<string, number>; all: number; missing: boolean } {
  const f = figures[s.driver], by = f?.bands ? Object.fromEntries(Object.entries(f.bands).map(([id, n]) => [id, sum(n.map((v, i) => v * s.band_weights[i]))])) : f?.by ?? {}, all = sum(Object.values(by));
  if (all > 0) return { by, all, missing: false };
  const revenue = figures.revenue?.by ?? {};
  return { by: revenue, all: sum(Object.values(revenue)), missing: true };
}
/** Each vertical's share of a cost by its rule, the same as private.allocation_shares finds in the database (migration 029).
 *  null without a rule. */
export function shareBy(way: Way, figures: Figures): Record<string, number> | null {
  if (!hasRule(way)) return null;
  const out: Record<string, number> = {};
  for (const s of way) { const w = weighed(s, figures); if (w.all > 0) for (const [id, v] of Object.entries(w.by)) out[id] = (out[id] ?? 0) + ((v / w.all) * s.pct) / 100; }
  return out;
}
/** Every vertical's cost of each kind, by its shares. */
export const costBy = (base: Base, shares: (Record<string, number> | null)[]): number[][] => base.units.map((u) => base.shared.map((v, t) => { const by = shares[t]; return by ? u.own[t] + v * (by[u.id] ?? 0) : u.plain[t]; }));

/** The same drivers with the same parts, in whatever order. */
export const sameWay = (a: Way, b: Way) => { const key = (w: Way) => w.filter((s) => s.pct > 0).map((s) => `${s.driver} ${s.pct.toFixed(2)} ${s.driver === "claims_count" ? s.band_weights.join() : ""}`).sort().join("|"); return key(a) === key(b); };
const stored = (k: SharedCost, pools: StoredPool[]) => pools.filter((p) => p.cost_category === k.category && (!p.part || p.part === k.part));
/** The rule a kind of cost has in the P&L. */
export const inUse = (k: SharedCost, pools: StoredPool[]): Way => { const own = stored(k, pools).filter((p) => p.is_active); return own.length ? wayFrom(own) : NO_RULE; };
/** What a choice begins with: the rule in use, else the one that was saved last. */
export const startOf = (k: SharedCost, pools: StoredPool[]): Way => { const own = stored(k, pools); return own.length ? wayFrom(own) : RECOMMENDED[k.category]; };

/** The rule of an office, as the route takes it. */
export type OfficeRule = { category: Category; active: boolean; pools: Pool[] };
/** One row for each driver: one list where payroll and non payroll are shared alike. `ways` as in SHARED_COSTS. */
export function ruleOf(category: Category, ways: Way[]): OfficeRule {
  const own = ways.filter((_, i) => SHARED_COSTS[i].category === category);
  const rows = (way: Way, part: Part | null): Pool[] => way.filter((s) => s.pct > 0).map((s, i, l) => { const n = l.slice(0, i).filter((x) => x.driver === s.driver).length; return { name: `${driverLabel(s.driver)}${n ? ` ${n + 1}` : ""}`, part, pool_pct: s.pct, driver: s.driver, driver2: null, mix_pct: 100, band_weights: s.band_weights }; });
  return { category, active: own.some(hasRule), pools: sameWay(own[0], own[1]) ? rows(own[0], null) : [...rows(own[0], "pay"), ...rows(own[1], "other")] };
}
/** The rule of an office as it is stored, to take a change back. */
export function storedRule(category: Category, pools: StoredPool[]): OfficeRule | null {
  const own = pools.filter((p) => p.cost_category === category);
  return own.length ? { category, active: own.every((p) => p.is_active), pools: own.map(({ name, part, pool_pct, driver, driver2, mix_pct, band_weights }) => ({ name, part, pool_pct, driver, driver2, mix_pct, band_weights })) } : null;
}

const cents = (v: number) => Math.round(v * 100) / 100;
/** A driver's part set to `pct`. The others take what that leaves, the last of them first, so that it stays 100%. */
export function withPct(way: Way, at: number, pct: number): Way {
  const out = way.map((s) => ({ ...s })), to = way.length === 1 ? 100 : cents(Math.min(100, Math.max(0, pct || 0)));
  let left = way[at].pct - to;
  out[at].pct = to;
  for (let i = out.length - 1; i >= 0 && Math.abs(left) > 1e-6; i--) {
    if (i === at) continue;
    const pct = Math.max(0, cents(out[i].pct + left));
    left -= pct - out[i].pct;
    out[i].pct = pct;
  }
  return out;
}
/** The drivers that are most often added, in this order; the others follow as they are listed. */
const NEXT = ["aop_revenue", "headcount", "effort", "revenue"];
/** One more driver, with half of the last one's part. */
export function withDriver(way: Way, figures: Figures): Way {
  const taken = new Set(way.map((s) => s.driver)), free = [...NEXT, ...DRIVERS.map((d) => d.id)].filter((d) => !taken.has(d)), driver = free.find((d) => figures[d]) ?? free[0];
  if (!driver || !hasRule(way)) return way;
  const from = way[way.length - 1].pct >= 1 ? way.length - 1 : way.findIndex((s) => s.pct === Math.max(...way.map((x) => x.pct))), half = cents(way[from].pct / 2);
  return [...way.map((s, i) => (i === from ? { ...s, pct: cents(s.pct - half) } : s)), slice(driver, half)];
}
/** One driver less. Its part goes to the last of the others. */
export function withoutDriver(way: Way, at: number): Way {
  const out = way.filter((_, i) => i !== at);
  return out.map((s, i) => (i === out.length - 1 ? { ...s, pct: cents(s.pct + way[at].pct) } : s));
}
/** Another driver in the place of one. */
export const withChoice = (way: Way, at: number, driver: string): Way => (driver === BOOKED ? NO_RULE : way.map((s, i) => (i === at ? slice(driver, s.pct, DEFAULT_BAND_WEIGHTS) : s)));
