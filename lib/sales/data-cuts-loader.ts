/** Server-side loader for the MIS / AOP data cuts. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { rowsOf } from "@/lib/supabase/rows";
import { committedBrokerage } from "@/lib/aop/economics";
import { loadPlanLines } from "@/lib/aop/plan-lines";
import { planYear } from "@/lib/aop/plan-year";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { ALL_MONTHS, closedMonths, planIsEstimate, scopedValues, type CostOverride, type Dataset } from "@/lib/pl/head-data";
import { loadSalesData, type PolicyRow } from "@/lib/sales/policy-rollups";
import { blankFact, type Basis, type DataCuts, type Fact, type Head, type HeadInput, type Measured, type Unit } from "@/lib/sales/data-cuts";
import { fyFor } from "@/lib/dept-costs/model";

/** Revenue of a sales head, or without one of the company, from the management P&L: posted
 *  to date, the Latest Estimate of the full year, and the AOP in hand. */
export function headRevenue(cost: CostOverride, unit?: string): Record<Measured, number> {
  const of = (d: Dataset, months: number[]) => { const v = scopedValues(d, months, cost, unit ? [unit] : undefined); return v.NEW + v.RENEWAL + v.CONSULT; };
  return { mis: cost.books?.done ? of("mis_actual", closedMonths(cost)) : 0, le: of("mis_le", ALL_MONTHS), aop: of("aop_plan", ALL_MONTHS) };
}

export async function loadDataCuts(supabase: SupabaseClient, orgId: string): Promise<DataCuts> {
  const plan = planYear(supabase, orgId);
  const [{ fy: planFy, basis: basisFy }, sales, unitRows, inputRows, planRows, cost, before] = await Promise.all([
    plan,
    loadSalesData(supabase, orgId, "year"),
    supabase.from("reporting_units").select("id, layer, code, name").eq("org_id", orgId).order("sort_order"),
    supabase.from("productivity_inputs").select("basis, business_unit_id, rm_count, avg_ctc, reward_amt, is_demo").eq("org_id", orgId),
    plan.then((p) => loadPlanLines(supabase, orgId, p.fy)),
    loadCostConfig(supabase, orgId),
    // The AOP is compared with the year before it, which has ended once the year of the AOP has begun.
    plan.then(async (p) => {
      if (!p.begun) return null;
      const [sales, cost] = await Promise.all([loadSalesData(supabase, orgId, "year", p.basis), loadCostConfig(supabase, orgId, undefined, { aop: true })]);
      return { sales, cost };
    }),
  ]);
  const everyRow = before ? [...sales.rows, ...before.sales.rows] : sales.rows;

  const heads: Head[] = sales.bus.map((b) => ({ id: b.id, code: b.code, name: b.name, unitId: b.reporting_unit_id }));
  const states = [...new Set(everyRow.map((r) => r.state).filter(Boolean) as string[])].sort();
  const index = (ids: string[]) => {
    const m = new Map(ids.map((id, i) => [id, i]));
    return (id: string | null) => (id ? m.get(id) ?? -1 : -1);
  };
  const buIx = index(heads.map((h) => h.id));
  const lobIx = index(sales.productLines.map((p) => p.id));
  const stateIx = index(states);
  const branchIx = index(sales.branches.map((b) => b.id));
  const clientIx = index([...new Set(everyRow.map((r) => r.client_id).filter(Boolean) as string[])]);

  // ---- MIS: the policy book, already scaled to ledger revenue per head.
  const factsFrom = (rows: PolicyRow[]) => {
    const out = new Map<string, Fact>();
    for (const r of rows) {
      const bu = buIx(r.business_unit_id);
      if (bu < 0 || !r.window) continue;
      const f: Fact = {
        bu, basis: r.business_type === "new" ? 0 : r.business_type === "renewal" ? 1 : -1,
        lob: lobIx(r.product_line_id), state: stateIx(r.state), branch: branchIx(r.branch_id), client: clientIx(r.client_id),
        rev: 0, prem: 0, brok: 0, prev: 0, n: 0, renewed: 0, lost: 0,
      };
      const key = [f.bu, f.basis, f.lob, f.state, f.branch, f.client].join("|");
      const g = out.get(key) ?? f;
      if (r.window === "current") {
        g.rev += r.brokerage;
        g.prem += r.premium;
        g.brok += r.booked;
        g.n += r.count;
      } else {
        g.prev += r.brokerage;
        // Annual policies from the prior window have expired: did they renew?
        if (r.renewal_status === "renewed") g.renewed += r.brokerage;
        else if (r.renewal_status === "lost") g.lost += r.brokerage;
      }
      out.set(key, g);
    }
    return [...out.values()];
  };
  const misFacts = factsFrom(sales.rows), yearFacts = before ? factsFrom(before.sales.rows) : misFacts;
  const revenue = heads.map((h) => headRevenue(cost, h.id)), aopControl = revenue.map((r) => r.aop), estimate = before ? heads.map((h) => headRevenue(before.cost, h.id).le) : revenue.map((r) => r.le);

  // ---- AOP: the management P&L's figure per head, split by the head's own plan (New/Renewal
  // and LOB where entered) and the geography/branch mix of the year it is compared with.
  const aopFacts: Fact[] = [];
  const mixOf = (bu: number, keyOf: (f: Fact) => string) => {
    const m = new Map<string, number>();
    let sum = 0;
    for (const f of yearFacts) {
      if (f.bu !== bu || f.rev <= 0) continue;
      m.set(keyOf(f), (m.get(keyOf(f)) ?? 0) + f.rev);
      sum += f.rev;
    }
    return [...m].map(([k, v]) => ({ key: k.split("|").map(Number), w: sum > 0 ? v / sum : 0 }));
  };
  heads.forEach((h, bu) => {
    const total = aopControl[bu];
    if (total <= 0) return;
    const plan = planRows
      .filter((p) => p.business_unit_id === h.id && p.included !== false)
      .map((p) => ({ basis: p.basis === "new" ? 0 : 1, lob: lobIx(p.product_line_id), prem: Number(p.planned_premium) || 0, amt: committedBrokerage(p) }))
      .filter((p) => p.amt > 0);
    const planTotal = plan.reduce((s, p) => s + p.amt, 0), somewhere = <T,>(mix: T[], none: T) => (mix.length ? mix : [none]);
    const lobMix = somewhere(mixOf(bu, (f) => String(f.lob)), { key: [-1], w: 1 });
    const placeMix = somewhere(mixOf(bu, (f) => `${f.state}|${f.branch}`), { key: [-1, -1], w: 1 });

    // Per rupee of the head's AOP revenue: revenue, premium and the brokerage on that premium.
    const cells = new Map<string, { basis: number; lob: number; rev: number; prem: number; brok: number }>();
    const add = (basis: number, lob: number, rev: number, prem: number, brok: number) => {
      const k = `${basis}|${lob}`, c = cells.get(k) ?? { basis, lob, rev: 0, prem: 0, brok: 0 };
      c.rev += rev; c.prem += prem; c.brok += brok;
      cells.set(k, c);
    };
    if (planTotal > 0) {
      for (const p of plan) for (const l of p.lob >= 0 ? [{ key: [p.lob], w: 1 }] : lobMix) add(p.basis, l.key[0], (p.amt / planTotal) * l.w, (p.prem / planTotal) * l.w, (p.amt / planTotal) * l.w);
    } else {
      // No plan yet: the mix as it is, and premium that grows with revenue.
      const mine = yearFacts.filter((f) => f.bu === bu && f.rev > 0), rev = mine.reduce((s, f) => s + f.rev, 0);
      for (const f of mine) add(f.basis, f.lob, f.rev / rev, f.prem / rev, f.brok / rev);
      if (!mine.length) add(-1, -1, 1, 0, 0);
    }
    for (const c of cells.values())
      for (const p of placeMix)
        aopFacts.push({
          ...blankFact(bu, total * c.rev * p.w),
          basis: c.basis, lob: c.lob, state: p.key[0], branch: p.key[1], prem: total * c.prem * p.w, brok: total * c.brok * p.w,
        });
  });

  const num = (v: any) => (v === null || v === undefined ? null : Number(v)), entered = rowsOf(inputRows);
  const inputsFor = (basis: Basis): HeadInput[] =>
    heads.map((h) => {
      const r = entered.find((x) => x.basis === basis && x.business_unit_id === h.id);
      return { rm: num(r?.rm_count), ctc: num(r?.avg_ctc), reward: num(r?.reward_amt), demo: !!r?.is_demo };
    });
  const inputs = { mis: inputsFor("mis"), aop: inputsFor("aop") };
  const round = (f: Fact): Fact => ({ ...f, rev: Math.round(f.rev), prem: Math.round(f.prem), brok: Math.round(f.brok), prev: Math.round(f.prev), renewed: Math.round(f.renewed), lost: Math.round(f.lost) });

  return {
    dims: {
      heads,
      units: rowsOf<Unit>(unitRows as any),
      basis: ["New", "Renewal"],
      lob: sales.productLines.map((p) => p.name),
      state: states,
      branch: sales.branches.map((b) => b.name),
    },
    facts: { mis: misFacts.map(round), aop: aopFacts.map(round), ...(before ? { le: yearFacts.map(round) } : {}) },
    inputs,
    control: { mis: revenue.map((r) => r.mis), le: estimate, aop: aopControl, year: revenue.map((r) => r.le) },
    labels: { mis: `${fyFor(0)} Actual, ${sales.label}`, le: `${basisFy} Latest Estimate`, aop: `${planFy} AOP${planIsEstimate(cost) ? ", management estimate" : ""}` },
    unassigned: headRevenue(cost).mis - revenue.reduce((t, r) => t + r.mis, 0),
    demo: { inputs: heads.filter((_, i) => inputs.mis[i].demo || inputs.aop[i].demo).length, businessType: sales.businessTypeDemo },
    book: { policyBook: sales.bookCurrent, ledger: Object.values(sales.ledgerByBu).reduce((s, v) => s + v, 0) },
  };
}
