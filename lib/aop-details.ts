/* ============================================================================
 * AOP per-vertical drill-down data — customers, costs and a P&L for one vertical.
 * Shared by the AOP Board and AOP Approvals pages. Server-side only.
 * ========================================================================== */

import { isCommitted, lineBrokerage, paperImpact } from "@/lib/aop/economics";
import { deptStatus, isFee, isOverhead, readPlanCosts } from "@/lib/aop/plan-costs";
import { deptLabel } from "@/lib/dept-costs/model";
import { loadPlanLines } from "@/lib/aop/plan-lines";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { rowsOf } from "@/lib/supabase/rows";
import { OTHERS } from "@/lib/aop/book";

export type AopCustomer = {
  client: string;
  product: string;
  basis: string;
  premium: number;
  brokPct: number; // the normal rate, before the consultation paper
  conversionPct: number;
  brokerage: number;
  paper: number; // part of brokerage that comes from the consultation paper
  counts: boolean; // renewal, or conversion >= threshold — counts toward committed brokerage
};

export type AopCost = {
  category: string;
  label: string;
  headcount: number;
  amount: number;
  start?: number; // new hiring that joins after April: the month, April being 1
  from?: string; // the department that charged it, and where its approval stands, or the rule it comes from
  shared?: boolean; // its part of the Mid Office or Support cost of departments and payroll
  pay?: boolean; // payroll that Finance entered on Payroll Cost
};

export type AopDetail = {
  customers: AopCustomer[];
  costs: AopCost[];
  brokerage: number; // committed brokerage (counting lines only)
  paper: number; // part of it that comes from the consultation paper
  fees: number; // distribution fees of a Retail vertical, which come off it
  ownCost: number; // the present team + hiring + direct, with what departments charged to the vertical
  team: number; // payroll of the present team, as Finance entered it
  hiring: number;
  dept: number; // part of ownCost charged by departments
  midOffice: number; // mid-office cost (CM1 → CM2)
  support: number; // back-office / support expenses (CM2 → EBITDA)
  overhead: number; // midOffice + support (kept for back-compat)
  payroll: number; // all payroll Finance entered: team, and the part of it in midOffice and support
  costed: boolean; // Finance has added its mid office and support cost, or confirmed that there is none
  cm1: number; // Contribution Margin 1 = brokerage − distribution fees − BH/own cost
  cm2: number; // Contribution Margin 2 = CM1 − mid-office cost
  profit: number; // EBITDA = CM2 − support expenses
  margin: number;
  premiumTotal: number;
  clientCount: number;
};

export const EMPTY_DETAIL: AopDetail = { customers: [], costs: [], brokerage: 0, paper: 0, fees: 0, ownCost: 0, team: 0, hiring: 0, dept: 0, midOffice: 0, support: 0, overhead: 0, payroll: 0, costed: false, cm1: 0, cm2: 0, profit: 0, margin: 0, premiumTotal: 0, clientCount: 0 };

const MID_OFFICE_CATS = new Set(["mid_office"]);
const SUPPORT_CATS = new Set(["back_office"]);

/** Fetch a per-business-unit AOP detail map for a fiscal year. `live` as in loadPlanCosts. */
export async function fetchAopDetails(
  supabase: any,
  orgId: string,
  fiscalYear: string,
  live = true
): Promise<Record<string, AopDetail>> {
  const [plan, { costs, fixed }, subs, clients, products] = await Promise.all([
    loadPlanLines(supabase, orgId, fiscalYear),
    readPlanCosts(supabase, orgId, fiscalYear, undefined, live),
    supabase.from("aop_submissions").select("business_unit_id, status").eq("org_id", orgId).eq("fiscal_year", fiscalYear),
    fetchAll<any>((a, b) => supabase.from("clients").select("id, name").eq("org_id", orgId).order("id").range(a, b)),
    supabase.from("product_lines").select("id, name"),
  ]);

  const clientName = new Map<string, string>((clients ?? []).map((c: any) => [c.id, c.name]));
  const plName = new Map<string, string>(rowsOf(products).map((p) => [p.id, p.name]));

  const map: Record<string, AopDetail> = {};
  const ensure = (bu: string) =>
    (map[bu] ??= { ...EMPTY_DETAIL, customers: [], costs: [] });

  (plan ?? []).forEach((p: any) => {
    if (p.included === false) return;
    const d = ensure(p.business_unit_id);
    const premium = Number(p.planned_premium) || 0;
    const brokPct = Number(p.brokerage_pct) || 0;
    const conversionPct = Number(p.conversion_pct) || 0;
    const brokerage = lineBrokerage(p);
    const paper = paperImpact(p);
    const counts = isCommitted(p);
    d.customers.push({
      client: (p.client_id && clientName.get(p.client_id)) || OTHERS,
      product: (p.product_line_id && plName.get(p.product_line_id)) || "—",
      basis: p.basis ?? "—",
      premium, brokPct, conversionPct, brokerage, paper, counts,
    });
    d.premiumTotal += premium;
    if (counts) { d.brokerage += brokerage; d.paper += paper; }
  });

  costs.forEach((c) => {
    const d = ensure(c.business_unit_id);
    const amount = c.amount, fee = isFee(c);
    d.costs.push({ category: fee ? "fees" : c.category, label: c.label || c.category, headcount: c.headcount, amount, ...((c.start_month ?? 1) > 1 && { start: c.start_month }), ...(c.dept && { from: `${deptLabel(c.dept.id)} · ${deptStatus(c.dept.id, c.dept.status)}` }), ...(c.pay === "direct" && { from: "Entered by Finance" }), ...(c.category === "fees" && { from: "By the rate in the Rule Engine" }), ...(c.shared && { shared: true }), ...(c.pay && { pay: true }) });
    if (isOverhead(c) && !c.shared) d.costed = true;
    if (c.category === "hiring") d.hiring += amount;
    if (c.dept) d.dept += amount;
    if (c.pay) d.payroll += amount;
    if (c.pay === "direct") d.team += amount;
    if (fee) d.fees += amount;
    else if (MID_OFFICE_CATS.has(c.category)) d.midOffice += amount;
    else if (SUPPORT_CATS.has(c.category)) d.support += amount;
    else d.ownCost += amount;
  });

  const past = new Set(rowsOf<any>(subs).filter((s) => ["finance_updated", "approved"].includes(s.status)).map((s) => s.business_unit_id));
  Object.entries(map).forEach(([bu, d]) => {
    if (fixed || past.has(bu)) d.costed = true;
    d.overhead = d.midOffice + d.support;
    d.cm1 = d.brokerage - d.fees - d.ownCost;
    d.cm2 = d.cm1 - d.midOffice;
    d.profit = d.cm2 - d.support;
    d.margin = d.brokerage > 0 ? (d.profit / d.brokerage) * 100 : 0;
    d.clientCount = d.customers.length;
    d.customers.sort((a, b) => b.brokerage - a.brokerage);
    d.costs.sort((a, b) => b.amount - a.amount);
  });

  return map;
}
