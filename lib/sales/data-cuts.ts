/**
 * MIS / AOP data cuts — one engine for every revenue cut (reporting layer,
 * New/Renewal, LOB, geography, branch), parameter (premium, brokerage, reward)
 * and KPI. Pure and client-safe: the page and the Excel export share it.
 */

export type Basis = "mis" | "aop";
export type CutDim = "basis" | "lob" | "state" | "branch";
export type Layer = "corporate" | "reinsurance" | "retail";

/** Dimension fields are indexes into Dims; -1 = not tagged. Amounts in ₹. */
export type Fact = {
  bu: number;
  basis: number; // 0 New, 1 Renewal
  lob: number;
  state: number;
  branch: number;
  client: number;
  rev: number; // incl. reward
  prem: number;
  prev: number; // prior-year revenue (MIS only)
  n: number; // policies
  renewed: number; // expired revenue that renewed / was lost (MIS only)
  lost: number;
};

export type Unit = { id: string; layer: Layer; code: string; name: string };
export type Head = { id: string; code: string; name: string; unitId: string | null };
export type HeadInput = { rm: number | null; ctc: number | null; reward: number | null; demo: boolean };
export type Dims = { heads: Head[]; units: Unit[]; basis: string[]; lob: string[]; state: string[]; branch: string[] };

export type DataCuts = {
  dims: Dims;
  facts: Record<Basis, Fact[]>;
  /** Per head, same order as dims.heads. */
  inputs: Record<Basis, HeadInput[]>;
  control: Record<Basis, number[]>;
  demo: { inputs: number; businessType: boolean };
  book: { policyBook: number; ledger: number };
};

export const LAYER_LABEL: Record<Layer, string> = { corporate: "Corporate", reinsurance: "Reinsurance", retail: "Retail" };
export const BASIS_LABEL: Record<Basis, string> = { mis: "FY 2026-27 Actual", aop: "FY 2027-28 Plan" };
export const DIM_LABEL: Record<CutDim, string> = { basis: "New / Renewal", lob: "LOB", state: "Geography", branch: "Branch" };
export const NOT_TAGGED = "Not tagged";

export type Filters = Partial<Record<CutDim, number>>;
export type Scope = { id: string; label: string; group: string; heads: number[] };

/** Every selectable level: platform → layer → team → sales head. Labels are unique. */
export function buildScopes(d: Dims): Scope[] {
  const all = d.heads.map((_, i) => i);
  const inUnits = (ids: Set<string>) => all.filter((i) => d.heads[i].unitId && ids.has(d.heads[i].unitId!));
  const out: Scope[] = [{ id: "all", label: "Edme Platform", group: "Platform", heads: all }];
  const unassigned = all.filter((i) => !d.heads[i].unitId);
  (["corporate", "reinsurance"] as Layer[]).forEach((l) => {
    const heads = inUnits(new Set(d.units.filter((u) => u.layer === l).map((u) => u.id)));
    out.push({ id: `layer:${l}`, label: LAYER_LABEL[l], group: "Reporting layer", heads: l === "corporate" ? [...heads, ...unassigned] : heads });
  });
  d.units.forEach((u) => out.push({ id: `unit:${u.id}`, label: u.name, group: "Team", heads: inUnits(new Set([u.id])) }));
  if (unassigned.length) out.push({ id: "unassigned", label: "Unassigned sales heads", group: "Team", heads: unassigned });
  const used = new Set(out.map((s) => s.label));
  d.heads.forEach((h, i) => {
    if (!used.has(h.name)) out.push({ id: `head:${h.id}`, label: h.name, group: "Sales head", heads: [i] });
  });
  return out;
}

export type Measures = {
  revenue: number;
  premium: number;
  brokerage: number;
  reward: number;
  newRev: number;
  renewalRev: number;
  prev: number;
  policies: number;
  clients: number;
  yieldPct: number | null;
  retentionPct: number | null;
  top10Pct: number | null;
  rms: number | null;
  avgCtc: number | null;
  revPerRm: number | null;
  /** Revenue per RM ÷ average CTC — how many times an RM earns their cost. */
  revPerCtc: number | null;
};

const matches = (f: Fact, filters: Filters) =>
  (Object.keys(filters) as CutDim[]).every((k) => filters[k] === undefined || f[k] === filters[k]);

const rewardRatio = (dc: DataCuts, basis: Basis, bu: number) => {
  const c = dc.control[basis][bu];
  return c > 0 ? Math.min(1, (dc.inputs[basis][bu]?.reward ?? 0) / c) : 0;
};

/** Aggregate facts for a set of heads. RM / CTC KPIs only when no dimension filter
 *  is on — an RM is not split by LOB or state, so a partial figure would mislead. */
export function measure(dc: DataCuts, basis: Basis, heads: number[], filters: Filters = {}): Measures {
  const inScope = new Set(heads);
  let revenue = 0, premium = 0, reward = 0, newRev = 0, renewalRev = 0, prev = 0, policies = 0, renewed = 0, lost = 0;
  const byClient = new Map<number, number>();
  for (const f of dc.facts[basis]) {
    if (!inScope.has(f.bu) || !matches(f, filters)) continue;
    revenue += f.rev;
    premium += f.prem;
    prev += f.prev;
    policies += f.n;
    renewed += f.renewed;
    lost += f.lost;
    reward += f.rev * rewardRatio(dc, basis, f.bu);
    if (f.basis === 0) newRev += f.rev;
    else if (f.basis === 1) renewalRev += f.rev;
    if (f.client >= 0 && f.n > 0) byClient.set(f.client, (byClient.get(f.client) ?? 0) + f.rev);
  }

  let rms = 0, ctcBill = 0, rmRevenue = 0;
  const filtered = Object.values(filters).some((v) => v !== undefined);
  if (!filtered) {
    for (const i of heads) {
      const inp = dc.inputs[basis][i];
      if (!inp?.rm) continue;
      rms += inp.rm;
      rmRevenue += dc.control[basis][i];
      ctcBill += inp.rm * (inp.ctc ?? 0);
    }
  }
  const avgCtc = rms > 0 && ctcBill > 0 ? ctcBill / rms : null;
  const revPerRm = rms > 0 ? rmRevenue / rms : null;
  const top10 = [...byClient.values()].sort((a, b) => b - a).slice(0, 10).reduce((s, v) => s + v, 0);

  return {
    revenue, premium, reward, newRev, renewalRev, prev, policies,
    brokerage: revenue - reward,
    clients: byClient.size,
    yieldPct: premium > 0 ? (revenue / premium) * 100 : null,
    retentionPct: renewed + lost > 0 ? (renewed / (renewed + lost)) * 100 : null,
    top10Pct: byClient.size > 0 && revenue > 0 ? (top10 / revenue) * 100 : null,
    rms: rms || null,
    avgCtc,
    revPerRm,
    revPerCtc: revPerRm !== null && avgCtc ? revPerRm / avgCtc : null,
  };
}

export type CutRow = { key: number; label: string; mis: Measures; aop: Measures };

/** One row per member of a dimension, MIS and AOP together, largest first. */
export function cut(dc: DataCuts, dim: CutDim, heads: number[], filters: Filters = {}): CutRow[] {
  const names = dc.dims[dim];
  const keys = names.map((_, i) => i);
  if ((["mis", "aop"] as Basis[]).some((b) => dc.facts[b].some((f) => f[dim] === -1))) keys.push(-1);
  const rows = keys
    .filter((k) => filters[dim] === undefined || filters[dim] === k)
    .map((k) => {
      const f = { ...filters, [dim]: k };
      return { key: k, label: k === -1 ? NOT_TAGGED : names[k], mis: measure(dc, "mis", heads, f), aop: measure(dc, "aop", heads, f) };
    })
    .filter((r) => dim === "basis" || r.mis.revenue > 0 || r.aop.revenue > 0);
  return dim === "basis" ? rows : rows.sort((a, b) => b.mis.revenue - a.mis.revenue);
}

export type LayerRow = { id: string; scopeId: string; label: string; level: 0 | 1 | 2; mis: Measures; aop: Measures };

/** Corporate / Reinsurance / Retail → team → sales head, limited to `heads`. */
export function layerRows(dc: DataCuts, heads: number[], filters: Filters = {}): LayerRow[] {
  const { dims } = dc;
  const inScope = new Set(heads);
  const full = heads.length === dims.heads.length;
  const row = (id: string, scopeId: string, label: string, level: 0 | 1 | 2, hs: number[]): LayerRow => ({
    id, scopeId, label, level, mis: measure(dc, "mis", hs, filters), aop: measure(dc, "aop", hs, filters),
  });
  const out: LayerRow[] = [];
  const idx = dims.heads.map((_, i) => i).filter((i) => inScope.has(i));

  (["corporate", "reinsurance", "retail"] as Layer[]).forEach((l) => {
    const units = dims.units.filter((u) => u.layer === l);
    const groups = units.map((u) => ({ id: u.id, scopeId: `unit:${u.id}`, name: u.name, hs: idx.filter((i) => dims.heads[i].unitId === u.id) }));
    if (l === "corporate") {
      const un = idx.filter((i) => !dims.heads[i].unitId);
      if (un.length) groups.push({ id: "unassigned", scopeId: "unassigned", name: "Unassigned sales heads", hs: un });
    }
    const layerHeads = groups.flatMap((g) => g.hs);
    if (!full && !layerHeads.length) return;
    const single = units.length === 1 && units[0].name === LAYER_LABEL[l];
    out.push(row(`l-${l}`, single ? groups[0].scopeId : `layer:${l}`, LAYER_LABEL[l], 0, layerHeads));
    groups.forEach((g) => {
      if (!full && !g.hs.length) return;
      if (!single) out.push(row(`u-${g.id}`, g.scopeId, g.name, 1, g.hs));
      g.hs
        .filter((i) => dims.heads[i].name !== g.name)
        .sort((a, b) => dc.control.mis[b] - dc.control.mis[a])
        .forEach((i) => out.push(row(`h-${dims.heads[i].id}`, `head:${dims.heads[i].id}`, dims.heads[i].name, 2, [i])));
    });
  });
  return out;
}

export const growth = (now: number, base: number): number | null => (base > 0 ? ((now - base) / base) * 100 : null);
