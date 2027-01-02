/** Cost types, categories, drivers and the rules made of them. Shared names only; no I/O here. */
import { yearBeside } from "@/lib/aop/plan-year";

export type Purpose = "mis" | "aop";
export type Category = "mid" | "support";
export const CATEGORY_LABEL: Record<Category, string> = { mid: "Mid Office", support: "Support" };
/** Payroll and non payroll cost of an office can each have a rule of their own. */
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
/** Stands in the place of a driver where a cost has no rule: the cost stays as it is booked to each vertical, and goes by
 *  revenue where it is booked to none. */
export const BOOKED = "as_booked";
export const isDriver = (id: unknown): id is string => DRIVERS.some((d) => d.id === id);
export const driverLabel = (id: string) => DRIVERS.find((d) => d.id === id)?.label ?? (id === BOOKED ? "No rule" : id);

/** One driver of a rule, and how much of the cost goes by it, in percent. `band_weights` is for claims counted by size: what
 *  one claim of each size weighs. */
export type Slice = { driver: string; pct: number; band_weights: number[] };
/** How a cost is shared: by one driver or by several, which make 100% together. */
export type Way = Slice[];
export const slice = (driver: string, pct = 100, band_weights = DEFAULT_BAND_WEIGHTS): Slice => ({ driver, pct, band_weights });
export const NO_RULE: Way = [slice(BOOKED)];
export const hasRule = (way: Way) => way.some((s) => s.driver !== BOOKED);
/** What Mid Office and Support work goes by in a broker's house: the mix the rules began with (migration 015). */
export const RECOMMENDED: Record<Category, Way> = {
  mid: [slice("rfq", 25), slice("eb_lives", 25), slice("non_eb_revenue", 25), slice("claims_count", 12.5), slice("claims_value", 12.5)],
  support: [slice("revenue", 62.5), slice("headcount", 37.5)],
};
/** "AOP Revenue", or "50% RFQ count, 30% Head count and 20% AOP Revenue". */
export function wayName(way: Way): string {
  const list = way.filter((s) => s.pct > 0);
  if (list.length < 2) return list.length ? driverLabel(list[0].driver) : "the cost drivers";
  const names = list.map((s) => `${+s.pct.toFixed(2)}% ${driverLabel(s.driver)}`);
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** A row of the table: one driver of a rule. `pool_pct` is of the cost it is for: of one part, or where `part` is null of
 *  payroll and non payroll alike. Rows from before January 2027 can hold a second driver, which takes what `mix_pct` leaves. */
export type Pool = { name: string; part: Part | null; pool_pct: number; driver: string; driver2: string | null; mix_pct: number; band_weights: number[] };
export type StoredPool = Pool & { id: string; purpose: Purpose; cost_category: Category; is_active: boolean };
const near = (v: number) => Math.round(v * 1e4) / 1e4;
/** The rule that rows of the table make: a driver that stands in several of them is one. */
export function wayFrom(pools: Pick<Pool, "pool_pct" | "driver" | "driver2" | "mix_pct" | "band_weights">[]): Way {
  const out: Way = [];
  for (const p of pools) for (const [driver, pct] of (p.driver2 === null ? [[p.driver, p.pool_pct]] : [[p.driver, (p.pool_pct * p.mix_pct) / 100], [p.driver2, (p.pool_pct * (100 - p.mix_pct)) / 100]]) as [string, number][]) {
    const weights = driver === "claims_count" ? p.band_weights : DEFAULT_BAND_WEIGHTS, one = out.find((s) => s.driver === driver && s.band_weights.join() === weights.join());
    if (one) one.pct += pct; else if (pct > 0) out.push(slice(driver, pct, weights));
  }
  const first = [...out].sort((a, b) => b.pct - a.pct)[0];
  for (const s of out) s.pct = near(s.pct);
  // Thirds are stored with four decimals: what they leave of the 100% is the largest driver's.
  if (first) { const left = near(100 - out.reduce((t, s) => t + s.pct, 0)); if (Math.abs(left) <= 0.01) first.pct = near(first.pct + left); }
  return out;
}
export type Basis = "ready" | "current" | "partial" | "revenue";
export type ShareRow = {
  rule_id: string; purpose: Purpose; cost_category: Category; part: Part | null; pool_pct: number; is_active: boolean; business_unit_id: string; share: number; revenue_share: number; basis: Basis;
  /** The driver of the row, or its two, and the fraction of it that goes by AOP Revenue. */ by: Way; aop: number;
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
export const columnsFor = (ways: Way[]): VolumeColumn[] => { const used = new Set(ways.flatMap((w) => w.map((s) => s.driver))); return DRIVERS.filter((d) => used.has(d.id)).flatMap((d) => volumeColumns(d.id)); };
export const ALL_COLUMNS = DRIVERS.flatMap((d) => volumeColumns(d.id));
/** An AOP goes by the volumes of the year before for every driver that has none yet (loadFigures): those, by vertical and column. */
export function lastVolumes(volumes: VolumeRow[], fy: string): Map<string, number> {
  const out = new Map<string, number>(), before = yearBeside(fy, -1);
  for (const d of DRIVERS) {
    const keys = volumeColumns(d.id).map((c) => c.key), of = (y: string) => volumes.filter((v) => v.fiscal_year === y && keys.includes(v.driver));
    if (!of(fy).some((v) => v.value > 0)) for (const v of of(before)) out.set(`${v.business_unit_id}|${v.driver}`, v.value);
  }
  return out;
}

/** The table has no column for the part of a row: it stands before the name there, and as the rows of an office make
 *  100% together, those of each part count half. Written and read only here. */
const BEFORE: Record<Part, string> = { pay: "Payroll: ", other: "Non Payroll: " };
export const toTable = (pools: Pool[]) => pools.map(({ part, ...p }) => (part ? { ...p, name: BEFORE[part] + p.name, pool_pct: p.pool_pct / 2 } : p));
export function fromTable<T extends { name: string; pool_pct: number }>(p: T): T & { part: Part | null } {
  const part = PARTS.find((x) => p.name.startsWith(BEFORE[x])) ?? null;
  return part ? { ...p, part, name: p.name.slice(BEFORE[part].length), pool_pct: p.pool_pct * 2 } : { ...p, part };
}

/** The shares of each driver rolled up to one split for each part of a category's cost. A part without a rule has none. */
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
/** Both parts of an office in one phrase: "AOP Revenue", or "AOP Revenue for payroll and Head count for non payroll". */
export const inWords = (m: Partial<Record<Part, string>>) => (m.pay === m.other ? m.pay ?? "" : PARTS.filter((p) => m[p]).map((p) => `${m[p]} for ${PART_LABEL[p].toLowerCase()}`).join(" and "));
/** What the shared cost goes by where the drivers are in use. A part without a rule is left out. */
export function methodsFrom(rows: ShareRow[]): Methods {
  const out: Methods = {}, list = [...new Map(rows.filter((r) => r.is_active).map((r) => [r.rule_id, r])).values()];
  for (const r of list) for (const part of r.part ? [r.part] : PARTS) {
    const own = list.filter((x) => x.purpose === r.purpose && x.cost_category === r.cost_category && (!x.part || x.part === part));
    ((out[r.purpose] ??= {})[r.cost_category] ??= {})[part] ??= wayName(wayFrom(own.flatMap((x) => x.by.map((s) => ({ pool_pct: (x.pool_pct * s.pct) / 100, driver: s.driver, driver2: null, mix_pct: 100, band_weights: s.band_weights })))));
  }
  return out;
}

/** AOP Revenue is worked out from the plans, and the database does not know it: it shares such a row by its other driver,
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

/** What a cost page knows of the rules: those of both books, which book has fixed percentages in use for Support, and
 *  whether this login may change them. */
export type PageRules = { pools: StoredPool[]; fixed: Purpose[]; canEdit: boolean };

/** What is wrong with the rule of an office, in words, or null. */
export function ruleProblem(pools: Pool[]): string | null {
  const apart = pools.some((p) => p.part);
  if (apart && pools.some((p) => !p.part)) return "Every driver has to be for payroll or for non payroll";
  for (const part of apart ? PARTS : [null]) {
    const list = pools.filter((p) => p.part === part), of = part ? ` of ${PART_LABEL[part]}` : "", names = new Set<string>();
    if (!list.length) return `Choose at least one driver${of}`;
    for (const p of list) {
      const n = p.name.trim().toLowerCase();
      if (!n) return "Every driver needs a name";
      if (names.has(n)) return `"${p.name.trim()}" is listed twice${of}`;
      names.add(n);
      if (!part && fromTable(p).part) return `"${p.name.trim()}" cannot begin with a part of the cost`;
      if (p.driver2 === p.driver) return `${p.name}: choose two different drivers`;
      if (list.length + (p.driver2 === null ? 0 : 1) > 1 && [p.driver, p.driver2].includes(BOOKED)) return `A cost${of} either has drivers or no rule`;
    }
    const t = list.reduce((s, p) => s + (p.pool_pct || 0), 0);
    if (Math.abs(t - 100) > 0.01) return `The drivers${of} add up to ${+t.toFixed(2)}%. They must total 100%`;
  }
  return null;
}
