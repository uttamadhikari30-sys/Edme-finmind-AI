/** Cost types, categories, pools and drivers. Shared names only; no I/O here. */

export type Purpose = "mis" | "aop";
export type Category = "mid" | "support";
export const CATEGORY_LABEL: Record<Category, string> = { mid: "Mid Office", support: "Support" };

/** The rules of the Rule Engine are for the AOP of this year, and for MIS from its first day on. */
export const RULES_FROM = "FY 2027-28", RULES_START = "1 April 2027";

export type Driver = { id: string; label: string; group: "Volume" | "People" | "Workplace" | "Value" | "Neutral"; hint: string; auto?: boolean };

/** Claim size bands, smallest first. */
export const CLAIM_BANDS = ["Below ₹10 L", "₹10 L – 1 Cr", "₹1 – 10 Cr", "₹10 – 100 Cr", "Above ₹100 Cr"] as const;
export const DEFAULT_BAND_WEIGHTS = [1, 2, 4, 8, 15];

/** auto = the platform already holds the figure; the rest are entered per vertical. */
export const DRIVERS: Driver[] = [
  { id: "rfq", label: "RFQ count", group: "Volume", hint: "Placement: quotes requested from insurers" },
  { id: "placements", label: "Policies placed", group: "Volume", hint: "Placement: cases actually bound" },
  { id: "eb_lives", label: "EB lives covered", group: "Volume", hint: "Employee Benefits servicing" },
  { id: "endorsements", label: "Endorsements", group: "Volume", hint: "Servicing: mid-term changes handled" },
  { id: "service_requests", label: "Service requests", group: "Volume", hint: "Servicing: tickets or emails handled" },
  { id: "claims_count", label: "Claims: count by size", group: "Volume", hint: "Claims: each claim weighted by its size band" },
  { id: "claims_value", label: "Claims: value", group: "Value", hint: "Claims: rupee value handled" },
  { id: "transactions", label: "Invoices and vouchers", group: "Volume", hint: "Finance and accounts: entries processed" },
  { id: "legal_matters", label: "Contracts and legal matters", group: "Volume", hint: "Legal and compliance" },
  { id: "leads", label: "Leads and campaigns", group: "Volume", hint: "Marketing" },
  { id: "policies", label: "Policies in force", group: "Volume", hint: "Servicing and compliance", auto: true },
  { id: "clients", label: "Active clients", group: "Volume", hint: "Servicing and relationship support", auto: true },
  { id: "headcount", label: "Head count", group: "People", hint: "HR, IT, office and general support" },
  { id: "new_joiners", label: "New joiners", group: "People", hint: "Recruitment and training" },
  { id: "payroll_cost", label: "Payroll cost", group: "People", hint: "HR and payroll processing" },
  { id: "hours", label: "Hours spent", group: "People", hint: "Any team that keeps timesheets; the most exact method" },
  { id: "seats", label: "Seats or floor area", group: "Workplace", hint: "Rent, electricity, housekeeping" },
  { id: "system_users", label: "System users and licences", group: "Workplace", hint: "IT and software" },
  { id: "revenue", label: "Revenue", group: "Value", hint: "Management and general overhead", auto: true },
  { id: "non_eb_revenue", label: "Non-EB revenue", group: "Value", hint: "Non-EB servicing", auto: true },
  { id: "eb_revenue", label: "EB revenue", group: "Value", hint: "EB servicing when lives are not known", auto: true },
  { id: "premium", label: "Premium", group: "Value", hint: "Insurer relations, placement support", auto: true },
  { id: "equal", label: "Equal share", group: "Neutral", hint: "Costs every vertical causes alike", auto: true },
];
export const isDriver = (id: unknown): id is string => DRIVERS.some((d) => d.id === id);
export const driverLabel = (id: string) => DRIVERS.find((d) => d.id === id)?.label ?? id;

export type Pool = { name: string; pool_pct: number; driver: string; driver2: string | null; mix_pct: number; band_weights: number[] };
export type StoredPool = Pool & { id: string; purpose: Purpose; cost_category: Category; is_active: boolean };
export type Basis = "ready" | "current" | "partial" | "revenue";
export type ShareRow = { rule_id: string; purpose: Purpose; cost_category: Category; pool_pct: number; is_active: boolean; business_unit_id: string; share: number; revenue_share: number; basis: Basis };
export type VolumeRow = { fiscal_year: string; business_unit_id: string; driver: string; value: number };
/** rule book -> category -> vertical -> fraction of the category's cost */
export type Splits = Partial<Record<Purpose, Partial<Record<Category, Record<string, number>>>>>;

export type VolumeColumn = { key: string; label: string };
/** The figures Finance has to enter for a driver; claims need one per size band. */
export function volumeColumns(driver: string): VolumeColumn[] {
  if (driver === "claims_count") return CLAIM_BANDS.map((b, i) => ({ key: `claims_n${i + 1}`, label: `Claims count ${b}` }));
  if (driver === "claims_value") return CLAIM_BANDS.map((b, i) => ({ key: `claims_v${i + 1}`, label: `Claims value (₹) ${b}` }));
  const d = DRIVERS.find((x) => x.id === driver);
  return d && !d.auto ? [{ key: d.id, label: d.id === "payroll_cost" ? `${d.label} (₹)` : d.label }] : [];
}
export function columnsFor(pools: Pick<Pool, "driver" | "driver2" | "mix_pct">[]): VolumeColumn[] {
  const used = new Set(pools.flatMap((p) => (p.driver2 ? [p.driver, p.driver2] : [p.driver])));
  return DRIVERS.filter((d) => used.has(d.id)).flatMap((d) => volumeColumns(d.id));
}
export const ALL_COLUMNS = DRIVERS.flatMap((d) => volumeColumns(d.id));

/** Pool shares rolled up to one split per category. */
export function splitsFrom(rows: ShareRow[], activeOnly = true): Splits {
  const out: Splits = {};
  for (const r of rows) {
    if (activeOnly && !r.is_active) continue;
    const m = (((out[r.purpose] ??= {})[r.cost_category] ??= {}));
    m[r.business_unit_id] = (m[r.business_unit_id] ?? 0) + (Number(r.pool_pct) / 100) * Number(r.share);
  }
  return out;
}

/** The fraction of a shared cost that goes to a vertical: by the first split there is (a fixed percentage
 *  rule, then the cost drivers in use), else by its share of revenue. The P&L, Cost Control and the AOP all
 *  share department cost by this. */
export function shareOf(unit: string, revenue: number, ...splits: (Record<string, number> | undefined)[]): number {
  const by = splits.find(Boolean);
  return by ? by[unit] ?? 0 : revenue;
}

/** Shares an amount by weight, to the paisa and in full: revenue posted without a vertical would leave a part with
 *  nobody. In equal parts when no weight is known. */
export function shareOut(amount: number, weights: number[]): number[] {
  if (!weights.length) return [];
  const all = weights.reduce((t, w) => t + w, 0), paise = weights.map((w) => Math.round(amount * 100 * (all > 0 ? w / all : 1 / weights.length)));
  paise[weights.indexOf(Math.max(...weights))] += Math.round(amount * 100) - paise.reduce((t, v) => t + v, 0);
  return paise.map((v) => v / 100);
}

/** What is wrong with a set of pools, in words, or null. */
export function poolProblem(pools: Pool[]): string | null {
  if (!pools.length) return "Add at least one cost pool";
  const names = new Set<string>();
  for (const p of pools) {
    const n = p.name.trim().toLowerCase();
    if (!n) return "Give every cost pool a name";
    if (names.has(n)) return `Two cost pools are called "${p.name.trim()}"`;
    names.add(n);
    if (p.driver2 === p.driver) return `${p.name}: choose two different drivers`;
  }
  const t = pools.reduce((s, p) => s + (p.pool_pct || 0), 0);
  return Math.abs(t - 100) > 0.01 ? `The pools add up to ${+t.toFixed(2)}%. They must total 100%` : null;
}
