/** Cost types, categories, pools and drivers. Shared names only; no I/O here. */

export type Purpose = "mis" | "aop";
export type Category = "mid" | "support";
export const CATEGORY_LABEL: Record<Category, string> = { mid: "Mid Office", support: "Support" };
/** Payroll and non payroll cost of an office can each have pools of their own. */
export type Part = "pay" | "other";
export const PARTS: Part[] = ["pay", "other"];
export const PART_LABEL: Record<Part, string> = { pay: "Payroll", other: "Non Payroll" };

/** The rules of the Rule Engine are for the AOP of this year, and for MIS from its first day on. */
export const RULES_FROM = "FY 2027-28", RULES_START = "1 April 2027";

export type Driver = { id: string; label: string; group: "Volume" | "People" | "Workplace" | "Value" | "Neutral"; hint: string; auto?: boolean };

/** Claim size bands, smallest first. */
export const CLAIM_BANDS = ["Below ₹10 L", "₹10 L – 1 Cr", "₹1 – 10 Cr", "₹10 – 100 Cr", "Above ₹100 Cr"] as const;
export const DEFAULT_BAND_WEIGHTS = [1, 2, 4, 8, 15];

/** auto = the platform already holds the figure; the rest are entered per vertical. */
export const DRIVERS: Driver[] = [
  { id: "aop_revenue", label: "AOP Revenue", group: "Value", hint: "Each vertical's revenue in the AOP being planned", auto: true },
  { id: "revenue", label: "Actual Revenue", group: "Value", hint: "Each vertical's revenue in the ledger this year", auto: true },
  { id: "non_eb_revenue", label: "Non-EB revenue", group: "Value", hint: "Non-EB servicing", auto: true },
  { id: "eb_revenue", label: "EB revenue", group: "Value", hint: "EB servicing when lives are not known", auto: true },
  { id: "premium", label: "Premium", group: "Value", hint: "Insurer relations, placement support", auto: true },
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
  { id: "effort", label: "Effort (% of time)", group: "People", hint: "The part of the teams' time each vertical takes, as Finance estimates it. No timesheets needed" },
  { id: "seats", label: "Seats or floor area", group: "Workplace", hint: "Rent, electricity, housekeeping" },
  { id: "system_users", label: "System users and licences", group: "Workplace", hint: "IT and software" },
  { id: "equal", label: "Equal share", group: "Neutral", hint: "Costs every vertical causes alike", auto: true },
];
export const isDriver = (id: unknown): id is string => DRIVERS.some((d) => d.id === id);
export const driverLabel = (id: string) => DRIVERS.find((d) => d.id === id)?.label ?? id;

/** `pool_pct` is of the cost the pool is for: of one part, or where `part` is null of payroll and non payroll alike. */
export type Pool = { name: string; part: Part | null; pool_pct: number; driver: string; driver2: string | null; mix_pct: number; band_weights: number[] };
export type StoredPool = Pool & { id: string; purpose: Purpose; cost_category: Category; is_active: boolean };
const pool = (name: string, pool_pct: number, driver: string, driver2: string | null = null): Pool => ({ name, part: null, pool_pct, driver, driver2, mix_pct: driver2 ? 50 : 100, band_weights: DEFAULT_BAND_WEIGHTS });
/** The cost pools that both offices begin with (migration 015). */
export const STANDARD_POOLS: Record<Category, Pool[]> = {
  mid: [pool("Placement", 25, "rfq"), pool("EB Servicing", 25, "eb_lives"), pool("Non-EB Servicing", 25, "non_eb_revenue"), pool("Claims", 25, "claims_count", "claims_value")],
  support: [pool("Management", 25, "revenue"), ...["Finance & Accounts", "Legal & Compliance", "Marketing"].map((name) => pool(name, 12.5, "revenue")), ...["HR & Training", "IT & Systems", "Office & Admin"].map((name) => pool(name, 12.5, "headcount"))],
};
export type Basis = "ready" | "current" | "partial" | "revenue";
export type ShareRow = {
  rule_id: string; purpose: Purpose; cost_category: Category; part: Part | null; pool_pct: number; is_active: boolean; business_unit_id: string; share: number; revenue_share: number; basis: Basis;
  /** What the pool is shared by, in words, and the fraction of it that goes by AOP Revenue. */ by: string; aop: number;
};
export type VolumeRow = { fiscal_year: string; business_unit_id: string; driver: string; value: number; /** Made up, until somebody enters the real figure. */ demo?: boolean };
/** rule book -> category -> part of its cost */
type ByPart<T> = Partial<Record<Purpose, Partial<Record<Category, Partial<Record<Part, T>>>>>>;
/** ... -> vertical -> fraction of that cost */
export type Splits = ByPart<Record<string, number>>;
/** ... -> what it is shared by, in words */
export type Methods = ByPart<string>;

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

/** The table has no column for the part of a pool: it stands before the name there, and as the pools of an office make
 *  100% together, those of each part count half. Written and read only here. */
const BEFORE: Record<Part, string> = { pay: "Payroll: ", other: "Non Payroll: " };
export const toTable = (pools: Pool[]) => pools.map(({ part, ...p }) => (part ? { ...p, name: BEFORE[part] + p.name, pool_pct: p.pool_pct / 2 } : p));
export function fromTable<T extends { name: string; pool_pct: number }>(p: T): T & { part: Part | null } {
  const part = PARTS.find((x) => p.name.startsWith(BEFORE[x])) ?? null;
  return part ? { ...p, part, name: p.name.slice(BEFORE[part].length), pool_pct: p.pool_pct * 2 } : { ...p, part };
}

/** "AOP Revenue", or "60% AOP Revenue and 40% Head count". */
export const methodName = (p: Pick<Pool, "driver" | "driver2" | "mix_pct">) =>
  p.driver2 === null || p.mix_pct >= 100 ? driverLabel(p.driver) : p.mix_pct <= 0 ? driverLabel(p.driver2) : `${+p.mix_pct.toFixed(2)}% ${driverLabel(p.driver)} and ${+(100 - p.mix_pct).toFixed(2)}% ${driverLabel(p.driver2)}`;

/** Pool shares rolled up to one split for each part of a category's cost. */
export function splitsFrom(rows: ShareRow[], activeOnly = true): Splits {
  const out: Splits = {};
  for (const r of rows) {
    if (activeOnly && !r.is_active) continue;
    const of = ((out[r.purpose] ??= {})[r.cost_category] ??= {});
    for (const part of r.part ? [r.part] : PARTS) {
      const m = (of[part] ??= {});
      m[r.business_unit_id] = (m[r.business_unit_id] ?? 0) + (r.pool_pct / 100) * r.share;
    }
  }
  return out;
}
/** What each part of an office's cost is shared by: the driver, or how many pools there are. */
export function methodOf(pools: { part: Part | null; by: string }[]): Record<Part, string> {
  const [pay, other] = PARTS.map((part) => { const by = pools.filter((p) => !p.part || p.part === part).map((p) => p.by); return new Set(by).size === 1 ? by[0] : `${by.length} cost pools`; });
  return { pay, other };
}
/** The same in one phrase: "AOP Revenue", or "AOP Revenue for payroll and Head count for non payroll". */
export const inWords = (m: Partial<Record<Part, string>>) => (m.pay === m.other ? m.pay ?? "" : `${m.pay} for payroll and ${m.other} for non payroll`);
/** What the shared cost goes by where the drivers are in use. */
export function methodsFrom(rows: ShareRow[]): Methods {
  const out: Methods = {}, pools = [...new Map(rows.filter((r) => r.is_active).map((r) => [r.rule_id, r])).values()];
  for (const r of pools) (out[r.purpose] ??= {})[r.cost_category] ??= methodOf(pools.filter((x) => x.purpose === r.purpose && x.cost_category === r.cost_category));
  return out;
}

/** AOP Revenue is worked out from the plans, and the database does not know it: it shares such a pool by the other driver,
 *  or by actual revenue. This puts the AOP's in. `revenue`: of every vertical, by rule book. */
export function byAopRevenue(rows: ShareRow[], revenue: Partial<Record<Purpose, Record<string, number>>>): ShareRow[] {
  return rows.map((r) => {
    const all = Object.values(revenue[r.purpose] ?? {}).reduce((t, v) => t + v, 0);
    if (!r.aop || !(all > 0)) return r;
    const own = (revenue[r.purpose]![r.business_unit_id] ?? 0) / all, other = r.basis !== "revenue";
    return { ...r, share: other ? own * r.aop + r.share * (1 - r.aop) : own, basis: other || r.aop === 1 ? "ready" : "partial" };
  });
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

/** What is wrong with the pools of an office, in words, or null. */
export function poolProblem(pools: Pool[]): string | null {
  const apart = pools.some((p) => p.part);
  if (apart && pools.some((p) => !p.part)) return "Every cost pool has to be for payroll or for non payroll";
  for (const part of apart ? PARTS : [null]) {
    const list = pools.filter((p) => p.part === part), of = part ? ` of ${PART_LABEL[part]}` : "", names = new Set<string>();
    if (!list.length) return `Add at least one cost pool${of}`;
    for (const p of list) {
      const n = p.name.trim().toLowerCase();
      if (!n) return "Give every cost pool a name";
      if (names.has(n)) return `Two cost pools${of} are called "${p.name.trim()}"`;
      names.add(n);
      if (!part && fromTable(p).part) return `"${p.name.trim()}" cannot begin with a part of the cost`;
      if (p.driver2 === p.driver) return `${p.name}: choose two different drivers`;
    }
    const t = list.reduce((s, p) => s + (p.pool_pct || 0), 0);
    if (Math.abs(t - 100) > 0.01) return `The pools${of} add up to ${+t.toFixed(2)}%. They must total 100%`;
  }
  return null;
}
