/**
 * MIS / AOP data cuts — one engine for every revenue cut (reporting layer,
 * New/Renewal, LOB, geography, branch), parameter (premium, brokerage, reward)
 * and KPI. Pure and client-safe: the page and the Excel export share it.
 */
import { unitLabel } from "@/lib/scope";

export type Basis = "mis" | "aop";
/** le: the year before the AOP in full, the actual mix of each head at its Latest Estimate. The
 *  AOP is a full year, so it is compared with this and not with the months to date. */
export type Measured = Basis | "le";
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
  brok: number; // brokerage on that premium by the policies or the plan itself: gives the yield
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
  facts: Record<Basis, Fact[]> & {
    /** Once the AOP's year has begun: the posted facts of the year before. Until then they are those of `mis`. */
    le?: Fact[];
  };
  /** Per head, same order as dims.heads. */
  inputs: Record<Basis, HeadInput[]>;
  /** Revenue per head, as the management P&L has it: mis to date, le and aop for the full year, and
   *  year: the full year that `mis` is part of, at its Latest Estimate. */
  control: Record<Measured | "year", number[]>;
  /** What each of them is called, with its period. */
  labels: Record<Measured, string>;
  /** Ledger revenue posted without a vertical, which no head holds. */
  unassigned: number;
  demo: { inputs: number; businessType: boolean };
  book: { policyBook: number; ledger: number };
};

export const LAYER_LABEL: Record<Layer, string> = { corporate: "Corporate", reinsurance: "Reinsurance", retail: "Retail" };
export const DIM_LABEL: Record<CutDim, string> = { basis: "New / Renewal", lob: "LOB", state: "Geography", branch: "Branch" };
export const NOT_TAGGED = "Not tagged";

export type Filters = Partial<Record<CutDim, number>>;
export type Scope = { id: string; label: string; group: string; heads: number[] };

/** A team, or a layer, that is one vertical of the same name shows the code of that vertical. */
const teamLabel = (d: Dims, name: string, own: number[]) => (own.length === 1 && d.heads[own[0]].name === name ? unitLabel(d.heads[own[0]]) : name);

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
  d.units.forEach((u) => { const own = inUnits(new Set([u.id])); out.push({ id: `unit:${u.id}`, label: teamLabel(d, u.name, own), group: "Team", heads: own }); });
  if (unassigned.length) out.push({ id: "unassigned", label: "Unassigned sales heads", group: "Team", heads: unassigned });
  const used = new Set([...out.map((s) => s.label), ...d.units.map((u) => u.name)]);
  d.heads.forEach((h, i) => {
    if (!used.has(h.name)) out.push({ id: `head:${h.id}`, label: unitLabel(h), group: "Sales head", heads: [i] });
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

const full = new WeakMap<DataCuts, Fact[]>();
/** The facts of a basis. Those of the Latest Estimate are the posted ones, brought to its full year head by head. */
export function factsOf(dc: DataCuts, basis: Measured): Fact[] {
  if (basis !== "le") return dc.facts[basis];
  if (!full.has(dc)) {
    const { le } = dc.control, posted = dc.facts.le ?? dc.facts.mis, have = le.map(() => 0);
    for (const f of posted) have[f.bu] += f.rev;
    const at = (f: Fact) => (have[f.bu] > 0 ? le[f.bu] / have[f.bu] : 0);
    full.set(dc, [
      ...posted.map((f) => { const x = at(f); return { ...f, rev: f.rev * x, prem: f.prem * x, brok: f.brok * x, renewed: f.renewed * x, lost: f.lost * x }; }),
      ...le.flatMap((v, bu) => (v > 0 && !(have[bu] > 0) ? [blankFact(bu, v)] : [])),
    ]);
  }
  return full.get(dc)!;
}
/** Revenue with nothing known about it but its head. */
export const blankFact = (bu: number, rev: number): Fact => ({ bu, basis: -1, lob: -1, state: -1, branch: -1, client: -1, rev, prem: 0, brok: 0, prev: 0, n: 0, renewed: 0, lost: 0 });

const matches = (f: Fact, filters: Filters) =>
  (Object.keys(filters) as CutDim[]).every((k) => filters[k] === undefined || f[k] === filters[k]);

const own = (basis: Measured): Basis => (basis === "aop" ? "aop" : "mis");
const rewardRatio = (dc: DataCuts, basis: Basis, bu: number) => {
  const c = dc.control[basis][bu];
  return c > 0 ? Math.min(1, (dc.inputs[basis][bu]?.reward ?? 0) / c) : 0;
};

/** Aggregate facts for a set of heads. RM / CTC KPIs only when no dimension filter
 *  is on — an RM is not split by LOB or state, so a partial figure would mislead.
 *  CTC is a year's cost, so the revenue per RM is a year's too: for the actual, the year at its Latest Estimate. */
export function measure(dc: DataCuts, basis: Measured, heads: number[], filters: Filters = {}): Measures {
  const inScope = new Set(heads);
  let revenue = 0, premium = 0, brok = 0, reward = 0, newRev = 0, renewalRev = 0, prev = 0, policies = 0, renewed = 0, lost = 0;
  const byClient = new Map<number, number>();
  for (const f of factsOf(dc, basis)) {
    if (!inScope.has(f.bu) || !matches(f, filters)) continue;
    revenue += f.rev;
    premium += f.prem;
    brok += f.brok;
    prev += f.prev;
    policies += f.n;
    renewed += f.renewed;
    lost += f.lost;
    reward += f.rev * rewardRatio(dc, own(basis), f.bu);
    if (f.basis === 0) newRev += f.rev;
    else if (f.basis === 1) renewalRev += f.rev;
    if (f.client >= 0 && f.n > 0) byClient.set(f.client, (byClient.get(f.client) ?? 0) + f.rev);
  }

  let rms = 0, ctcBill = 0, rmRevenue = 0;
  const filtered = Object.values(filters).some((v) => v !== undefined);
  if (!filtered) {
    for (const i of heads) {
      const inp = dc.inputs[own(basis)][i];
      if (!inp?.rm) continue;
      rms += inp.rm;
      rmRevenue += dc.control[basis === "mis" ? "year" : basis][i];
      ctcBill += inp.rm * (inp.ctc ?? 0);
    }
  }
  const avgCtc = rms > 0 && ctcBill > 0 ? ctcBill / rms : null;
  const revPerRm = rms > 0 && rmRevenue > 0 ? rmRevenue / rms : null;
  const top10 = [...byClient.values()].sort((a, b) => b - a).slice(0, 10).reduce((s, v) => s + v, 0);

  return {
    revenue, premium, reward, newRev, renewalRev, prev, policies,
    brokerage: revenue - reward,
    clients: byClient.size,
    yieldPct: premium > 0 ? (brok / premium) * 100 : null,
    retentionPct: renewed + lost > 0 ? (renewed / (renewed + lost)) * 100 : null,
    top10Pct: byClient.size > 0 && revenue > 0 ? (top10 / revenue) * 100 : null,
    rms: rms || null,
    avgCtc,
    revPerRm,
    revPerCtc: revPerRm !== null && avgCtc ? revPerRm / avgCtc : null,
  };
}

export type CutRow = { key: number; label: string } & Record<Measured, Measures>;
const all3 = (dc: DataCuts, heads: number[], filters: Filters): Record<Measured, Measures> => ({ mis: measure(dc, "mis", heads, filters), le: measure(dc, "le", heads, filters), aop: measure(dc, "aop", heads, filters) });

/** One row per member of a dimension, MIS and AOP together, largest first. */
export function cut(dc: DataCuts, dim: CutDim, heads: number[], filters: Filters = {}): CutRow[] {
  const names = dc.dims[dim];
  const keys = names.map((_, i) => i);
  if ((["le", "aop"] as const).some((b) => factsOf(dc, b).some((f) => f[dim] === -1))) keys.push(-1);
  const rows = keys
    .filter((k) => filters[dim] === undefined || filters[dim] === k)
    .map((k) => {
      const f = { ...filters, [dim]: k };
      return { key: k, label: k === -1 ? NOT_TAGGED : names[k], ...all3(dc, heads, f) };
    })
    .filter((r) => (dim === "basis" && r.key >= 0) || r.le.revenue > 0 || r.aop.revenue > 0);
  return dim === "basis" ? rows : rows.sort((a, b) => b.mis.revenue - a.mis.revenue || b.le.revenue - a.le.revenue);
}

export type LayerRow = { id: string; scopeId: string; label: string; level: 0 | 1 | 2 } & Record<Measured, Measures>;

/** Corporate / Reinsurance / Retail → team → sales head, limited to `heads`. */
export function layerRows(dc: DataCuts, heads: number[], filters: Filters = {}): LayerRow[] {
  const { dims } = dc;
  const inScope = new Set(heads);
  const full = heads.length === dims.heads.length;
  const row = (id: string, scopeId: string, label: string, level: 0 | 1 | 2, hs: number[]): LayerRow => ({
    id, scopeId, label, level, ...all3(dc, hs, filters),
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
    out.push(row(`l-${l}`, single ? groups[0].scopeId : `layer:${l}`, single ? teamLabel(dims, LAYER_LABEL[l], layerHeads) : LAYER_LABEL[l], 0, layerHeads));
    groups.forEach((g) => {
      if (!full && !g.hs.length) return;
      if (!single) out.push(row(`u-${g.id}`, g.scopeId, teamLabel(dims, g.name, g.hs), 1, g.hs));
      g.hs
        .filter((i) => dims.heads[i].name !== g.name)
        .sort((a, b) => dc.control.mis[b] - dc.control.mis[a] || dc.control.le[b] - dc.control.le[a])
        .forEach((i) => out.push(row(`h-${dims.heads[i].id}`, `head:${dims.heads[i].id}`, unitLabel(dims.heads[i]), 2, [i])));
    });
  });
  return out;
}

export const growth = (now: number, base: number): number | null => (base > 0 ? ((now - base) / base) * 100 : null);
