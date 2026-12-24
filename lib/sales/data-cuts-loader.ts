/** Server-side loader for the MIS / AOP data cuts. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { annualRevenue } from "@/lib/pl/head-data";
import { loadSalesData } from "@/lib/sales/policy-rollups";
import type { Basis, DataCuts, Fact, Head, HeadInput, Unit } from "@/lib/sales/data-cuts";
import { fyFor } from "@/lib/dept-costs/model";

export const PLAN_FY = fyFor(1);
/** AOP control = ledger actual × the management AOP's growth, so cuts tie to the AOP P&L. */
export const aopUplift = () => annualRevenue("aop_plan") / annualRevenue("mis_actual");
const CONVERSION_THRESHOLD = 60; // same rule as lib/aop-details.ts

export async function loadDataCuts(supabase: SupabaseClient, orgId: string): Promise<DataCuts> {
  const [sales, { data: unitRows }, { data: inputRows }, { data: planRows }] = await Promise.all([
    loadSalesData(supabase, orgId),
    supabase.from("reporting_units").select("id, layer, code, name").eq("org_id", orgId).order("sort_order"),
    supabase.from("productivity_inputs").select("basis, business_unit_id, rm_count, avg_ctc, reward_amt, is_demo").eq("org_id", orgId),
    supabase
      .from("aop_plan_lines")
      .select("business_unit_id, product_line_id, basis, planned_premium, brokerage_pct, conversion_pct, included")
      .eq("org_id", orgId)
      .eq("fiscal_year", PLAN_FY),
  ]);

  const heads: Head[] = sales.bus.map((b) => ({ id: b.id, code: b.code, name: b.name, unitId: b.reporting_unit_id }));
  const states = [...new Set(sales.rows.map((r) => r.state).filter(Boolean) as string[])].sort();
  const index = (ids: string[]) => {
    const m = new Map(ids.map((id, i) => [id, i]));
    return (id: string | null) => (id ? m.get(id) ?? -1 : -1);
  };
  const buIx = index(heads.map((h) => h.id));
  const lobIx = index(sales.productLines.map((p) => p.id));
  const stateIx = index(states);
  const branchIx = index(sales.branches.map((b) => b.id));
  const clientIx = index([...new Set(sales.rows.map((r) => r.client_id).filter(Boolean) as string[])]);

  // ---- MIS: the policy book, already scaled to ledger revenue per head.
  const mis = new Map<string, Fact>();
  for (const r of sales.rows) {
    const bu = buIx(r.business_unit_id);
    if (bu < 0 || !r.window) continue;
    const f: Fact = {
      bu, basis: r.business_type === "new" ? 0 : r.business_type === "renewal" ? 1 : -1,
      lob: lobIx(r.product_line_id), state: stateIx(r.state), branch: branchIx(r.branch_id), client: clientIx(r.client_id),
      rev: 0, prem: 0, prev: 0, n: 0, renewed: 0, lost: 0,
    };
    const key = [f.bu, f.basis, f.lob, f.state, f.branch, f.client].join("|");
    const g = mis.get(key) ?? f;
    if (r.window === "current") {
      g.rev += r.brokerage;
      g.prem += r.premium;
      g.n += 1;
    } else {
      g.prev += r.brokerage;
      // Annual policies from the prior window have expired: did they renew?
      if (r.renewal_status === "renewed") g.renewed += r.brokerage;
      else if (r.renewal_status === "lost") g.lost += r.brokerage;
    }
    mis.set(key, g);
  }
  const misFacts = [...mis.values()];
  const blank = (bu: number, rev: number): Fact => ({
    bu, basis: -1, lob: -1, state: -1, branch: -1, client: -1, rev, prem: 0, prev: 0, n: 0, renewed: 0, lost: 0,
  });
  const misControl = heads.map((h, i) => {
    const booked = misFacts.reduce((s, f) => (f.bu === i ? s + f.rev : s), 0);
    const ledger = sales.ledgerByBu[h.id] ?? 0;
    if (ledger > 0 && booked <= 0) misFacts.push(blank(i, ledger)); // revenue with no policies behind it
    return ledger > 0 ? ledger : booked;
  });

  // ---- AOP: control total per head, split by the head's own plan (New/Renewal and
  // LOB where entered) and its current geography/branch mix.
  const uplift = aopUplift();
  const aopControl = misControl.map((v) => v * uplift);
  const aopFacts: Fact[] = [];
  const mixOf = (bu: number, keyOf: (f: Fact) => string) => {
    const m = new Map<string, number>();
    let sum = 0;
    for (const f of misFacts) {
      if (f.bu !== bu || f.rev <= 0) continue;
      m.set(keyOf(f), (m.get(keyOf(f)) ?? 0) + f.rev);
      sum += f.rev;
    }
    return [...m].map(([k, v]) => ({ key: k.split("|").map(Number), w: sum > 0 ? v / sum : 0 }));
  };
  heads.forEach((h, bu) => {
    if (aopControl[bu] <= 0) return;
    const plan = ((planRows as any[]) ?? [])
      .filter((p) => p.business_unit_id === h.id && p.included !== false)
      .filter((p) => p.basis === "renewal" || (Number(p.conversion_pct) || 0) >= CONVERSION_THRESHOLD)
      .map((p) => ({ basis: p.basis === "new" ? 0 : 1, lob: lobIx(p.product_line_id), pct: Number(p.brokerage_pct) || 0, amt: ((Number(p.planned_premium) || 0) * (Number(p.brokerage_pct) || 0)) / 100 }))
      .filter((p) => p.amt > 0);
    const planTotal = plan.reduce((s, p) => s + p.amt, 0);
    const lobMix = mixOf(bu, (f) => String(f.lob));
    const placeMix = mixOf(bu, (f) => `${f.state}|${f.branch}`);
    const misRev = misFacts.reduce((s, f) => (f.bu === bu ? s + f.rev : s), 0);
    const misPrem = misFacts.reduce((s, f) => (f.bu === bu ? s + f.prem : s), 0);
    const misYield = misPrem > 0 ? misRev / misPrem : 0;

    const cells = new Map<string, { basis: number; lob: number; w: number; premW: number }>();
    const add = (basis: number, lob: number, w: number, yld: number) => {
      const k = `${basis}|${lob}`;
      const c = cells.get(k) ?? { basis, lob, w: 0, premW: 0 };
      c.w += w;
      c.premW += yld > 0 ? w / yld : 0;
      cells.set(k, c);
    };
    if (planTotal > 0) {
      for (const p of plan) {
        const w = p.amt / planTotal;
        if (p.lob >= 0) add(p.basis, p.lob, w, p.pct / 100);
        else lobMix.forEach((l) => add(p.basis, l.key[0], w * l.w, p.pct / 100));
      }
    } else {
      mixOf(bu, (f) => `${f.basis}|${f.lob}`).forEach((m) => add(m.key[0], m.key[1], m.w, misYield));
    }
    for (const c of cells.values())
      for (const p of placeMix)
        aopFacts.push({
          ...blank(bu, aopControl[bu] * c.w * p.w),
          basis: c.basis, lob: c.lob, state: p.key[0], branch: p.key[1], prem: aopControl[bu] * c.premW * p.w,
        });
  });

  const num = (v: any) => (v === null || v === undefined ? null : Number(v));
  const inputsFor = (basis: Basis): HeadInput[] =>
    heads.map((h) => {
      const r = ((inputRows as any[]) ?? []).find((x) => x.basis === basis && x.business_unit_id === h.id);
      return { rm: num(r?.rm_count), ctc: num(r?.avg_ctc), reward: num(r?.reward_amt), demo: !!r?.is_demo };
    });
  const inputs = { mis: inputsFor("mis"), aop: inputsFor("aop") };
  const round = (f: Fact): Fact => ({ ...f, rev: Math.round(f.rev), prem: Math.round(f.prem), prev: Math.round(f.prev), renewed: Math.round(f.renewed), lost: Math.round(f.lost) });

  return {
    dims: {
      heads,
      units: (unitRows as Unit[]) ?? [],
      basis: ["New", "Renewal"],
      lob: sales.productLines.map((p) => p.name),
      state: states,
      branch: sales.branches.map((b) => b.name),
    },
    facts: { mis: misFacts.map(round), aop: aopFacts.map(round) },
    inputs,
    control: { mis: misControl, aop: aopControl },
    demo: { inputs: heads.filter((_, i) => inputs.mis[i].demo || inputs.aop[i].demo).length, businessType: sales.businessTypeDemo },
    book: { policyBook: sales.bookCurrent, ledger: Object.values(sales.ledgerByBu).reduce((s, v) => s + v, 0) },
  };
}
