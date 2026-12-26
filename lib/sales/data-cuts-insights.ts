/**
 * Intelligence on top of the data cuts — every finding is computed from the
 * same facts the tables show and sized in ₹, so it can be checked. No model
 * calls and no invented commentary.
 */
import { cut, measure, NOT_TAGGED, type DataCuts, type Filters } from "@/lib/sales/data-cuts";

export type Finding = {
  id: string;
  kind: "opportunity" | "risk" | "plan";
  title: string;
  detail: string;
  impact: number | null; // ₹ revenue
};

const inCrores = (v: number) => `₹${(v / 1e7).toLocaleString("en-IN", { maximumFractionDigits: 1 })} Cr`;
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** `cr` formats money; the screen passes its own so text follows the unit selector. */
export function findings(dc: DataCuts, heads: number[], filters: Filters = {}, cr: (v: number) => string = inCrores): Finding[] {
  const out: Finding[] = [];
  const mis = measure(dc, "mis", heads, filters);
  if (mis.revenue <= 0) return out;

  // 1. Yield leakage — LOBs earning less than the scope's own average yield.
  if (mis.yieldPct !== null) {
    const low = cut(dc, "lob", heads, filters)
      .filter((r) => r.mis.yieldPct !== null && r.mis.yieldPct < mis.yieldPct!)
      .map((r) => ({ r, gap: (r.mis.premium * (mis.yieldPct! - r.mis.yieldPct!)) / 100 }))
      .sort((a, b) => b.gap - a.gap);
    const gap = low.reduce((s, x) => s + x.gap, 0);
    if (gap > 0)
      out.push({
        id: "yield", kind: "opportunity", impact: gap,
        title: `Improve ${low.length} low-yield LOB${low.length > 1 ? "s" : ""} to the ${mis.yieldPct.toFixed(1)}% average`,
        detail: `Largest gap: ${low[0].r.label} at ${low[0].r.mis.yieldPct!.toFixed(1)}%, worth ${cr(low[0].gap)}.`,
      });
  }

  // 2. RM productivity — heads below the median revenue per RM.
  const prod = heads
    .map((i) => ({ name: dc.dims.heads[i].name, m: measure(dc, "mis", [i], filters) }))
    .filter((x) => x.m.revPerRm !== null);
  if (prod.length >= 3) {
    const med = median(prod.map((x) => x.m.revPerRm!));
    const below = prod.filter((x) => x.m.revPerRm! < med).map((x) => ({ ...x, gap: (med - x.m.revPerRm!) * x.m.rms! })).sort((a, b) => b.gap - a.gap);
    if (below.length)
      out.push({
        id: "rm", kind: "opportunity", impact: below.reduce((s, x) => s + x.gap, 0),
        title: `Raise ${below.length} sales heads to median RM productivity`,
        detail: `Median is ${cr(med)} per RM. Largest gap: ${below[0].name} at ${cr(below[0].m.revPerRm!)}, worth ${cr(below[0].gap)}.`,
      });
  }

  // 3. Renewal leakage.
  if (mis.retentionPct !== null) {
    const lost = dc.facts.mis.reduce(
      (s, f) => (heads.includes(f.bu) && (Object.keys(filters) as (keyof Filters)[]).every((k) => filters[k] === undefined || f[k] === filters[k]) ? s + f.lost : s), 0
    );
    if (lost > 0)
      out.push({
        id: "retention", kind: "risk", impact: lost,
        title: `${cr(lost)} of expiring revenue was lost at renewal`,
        detail: `Retention is ${mis.retentionPct.toFixed(0)}% of decided renewals. Policies still marked open are not counted.`,
      });
  }

  // 4. Client concentration.
  if (mis.top10Pct !== null && mis.clients > 10)
    out.push({
      id: "concentration", kind: "risk", impact: (mis.revenue * mis.top10Pct) / 100,
      title: `Top 10 of ${mis.clients} clients bring ${mis.top10Pct.toFixed(0)}% of revenue`,
      detail: "The amount is the revenue exposed if those relationships are lost.",
    });

  // 5. Plan realism — where the AOP departs most from today's run-rate.
  const moves = (["basis", "lob"] as const)
    .flatMap((d) => cut(dc, d, heads, filters))
    .filter((r) => r.label !== NOT_TAGGED && r.mis.revenue > mis.revenue * 0.02)
    .map((r) => ({ r, d: r.aop.revenue - r.mis.revenue, pct: ((r.aop.revenue - r.mis.revenue) / r.mis.revenue) * 100 }));
  const up = [...moves].sort((a, b) => b.d - a.d)[0];
  const down = [...moves].sort((a, b) => a.d - b.d)[0];
  if (up && up.pct > 25)
    out.push({ id: "stretch", kind: "plan", impact: up.d, title: `AOP depends most on ${up.r.label}: +${up.pct.toFixed(0)}%`, detail: `Plan ${cr(up.r.aop.revenue)} against ${cr(up.r.mis.revenue)} actual. Please validate the supporting pipeline.` });
  if (down && down.d < 0)
    out.push({ id: "shrink", kind: "plan", impact: down.d, title: `AOP plans ${down.r.label} below current: ${down.pct.toFixed(0)}%`, detail: `Plan ${cr(down.r.aop.revenue)} against ${cr(down.r.mis.revenue)} actual. Confirm this is intended.` });

  return out.sort((a, b) => Math.abs(b.impact ?? 0) - Math.abs(a.impact ?? 0));
}

export type Bridge = { actual: number; volume: number; yieldEffect: number; plan: number };

/** Actual → plan, split into premium volume and yield. */
export function planBridge(dc: DataCuts, heads: number[], filters: Filters = {}): Bridge | null {
  const a = measure(dc, "mis", heads, filters);
  const p = measure(dc, "aop", heads, filters);
  if (a.premium <= 0 || p.premium <= 0) return null;
  const y0 = a.revenue / a.premium;
  const volume = (p.premium - a.premium) * y0;
  return { actual: a.revenue, volume, yieldEffect: p.revenue - a.revenue - volume, plan: p.revenue };
}

export type Levers = { yieldBps: number; retentionPts: number; productivityPct: number; newRms: number };
const NEW_RM_RAMP = 0.5; // a new RM delivers half the average in year one

/** What-if: revenue effect of each lever, against the gap to plan. */
export function simulate(dc: DataCuts, heads: number[], filters: Filters, l: Levers) {
  const a = measure(dc, "mis", heads, filters);
  const p = measure(dc, "aop", heads, filters);
  const decided = dc.facts.mis.reduce(
    (s, f) => (heads.includes(f.bu) && (Object.keys(filters) as (keyof Filters)[]).every((k) => filters[k] === undefined || f[k] === filters[k]) ? s + f.renewed + f.lost : s), 0
  );
  const retentionRoom = a.retentionPct === null ? 0 : 100 - a.retentionPct;
  const parts = {
    yield: (a.premium * l.yieldBps) / 10000,
    retention: (decided * Math.min(l.retentionPts, retentionRoom)) / 100,
    productivity: (a.revenue * l.productivityPct) / 100,
    hiring: l.newRms * (a.revPerRm ?? 0) * NEW_RM_RAMP,
  };
  const uplift = parts.yield + parts.retention + parts.productivity + parts.hiring;
  return { parts, uplift, hiringCost: l.newRms * (a.avgCtc ?? 0), revenue: a.revenue + uplift, gap: p.revenue - a.revenue, plan: p.revenue };
}
