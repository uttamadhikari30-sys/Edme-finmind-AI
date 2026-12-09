/* ============================================================================
 * AOP per-vertical drill-down data — customers, costs and a P&L for one vertical.
 * Shared by the AOP Board and AOP Approvals pages. Server-side only.
 * ========================================================================== */

export type AopCustomer = {
  client: string;
  product: string;
  basis: string;
  premium: number;
  brokPct: number;
  conversionPct: number;
  brokerage: number;
  counts: boolean; // renewal, or conversion >= threshold — counts toward committed brokerage
};

export type AopCost = {
  category: string;
  label: string;
  headcount: number;
  amount: number;
};

export type AopDetail = {
  customers: AopCustomer[];
  costs: AopCost[];
  brokerage: number; // committed brokerage (counting lines only)
  ownCost: number; // BH cost — hiring + direct
  midOffice: number; // mid-office cost (CM1 → CM2)
  support: number; // back-office / support expenses (CM2 → Operating Profit)
  overhead: number; // midOffice + support (kept for back-compat)
  cm1: number; // Contribution Margin 1 = brokerage − BH/own cost
  cm2: number; // Contribution Margin 2 = CM1 − mid-office cost
  profit: number; // Operating Profit = CM2 − support expenses
  margin: number;
  premiumTotal: number;
  clientCount: number;
};

const CONV_THRESHOLD = 60;
const MID_OFFICE_CATS = new Set(["mid_office"]);
const SUPPORT_CATS = new Set(["back_office"]);

/** Fetch a per-business-unit AOP detail map for a fiscal year. */
export async function fetchAopDetails(
  supabase: any,
  orgId: string,
  fiscalYear: string
): Promise<Record<string, AopDetail>> {
  const [{ data: plan }, { data: costs }, { data: clients }, { data: pls }] = await Promise.all([
    supabase
      .from("aop_plan_lines")
      .select("business_unit_id, client_id, product_line_id, basis, included, planned_premium, brokerage_pct, conversion_pct")
      .eq("org_id", orgId)
      .eq("fiscal_year", fiscalYear),
    supabase
      .from("aop_cost_lines")
      .select("business_unit_id, category, label, headcount, amount")
      .eq("org_id", orgId)
      .eq("fiscal_year", fiscalYear),
    supabase.from("clients").select("id, name").eq("org_id", orgId),
    supabase.from("product_lines").select("id, name"),
  ]);

  const clientName = new Map<string, string>((clients ?? []).map((c: any) => [c.id, c.name]));
  const plName = new Map<string, string>((pls ?? []).map((p: any) => [p.id, p.name]));

  const map: Record<string, AopDetail> = {};
  const ensure = (bu: string) =>
    (map[bu] ??= {
      customers: [], costs: [], brokerage: 0, ownCost: 0, midOffice: 0, support: 0, overhead: 0,
      cm1: 0, cm2: 0, profit: 0, margin: 0, premiumTotal: 0, clientCount: 0,
    });

  (plan ?? []).forEach((p: any) => {
    if (p.included === false) return;
    const d = ensure(p.business_unit_id);
    const premium = Number(p.planned_premium) || 0;
    const brokPct = Number(p.brokerage_pct) || 0;
    const conversionPct = Number(p.conversion_pct) || 0;
    const brokerage = (premium * brokPct) / 100;
    const counts = p.basis === "renewal" || conversionPct >= CONV_THRESHOLD;
    d.customers.push({
      client: (p.client_id && clientName.get(p.client_id)) || "Unnamed line",
      product: (p.product_line_id && plName.get(p.product_line_id)) || "—",
      basis: p.basis ?? "—",
      premium, brokPct, conversionPct, brokerage, counts,
    });
    d.premiumTotal += premium;
    if (counts) d.brokerage += brokerage;
  });

  (costs ?? []).forEach((c: any) => {
    const d = ensure(c.business_unit_id);
    const amount = Number(c.amount) || 0;
    d.costs.push({ category: c.category, label: c.label || c.category, headcount: Number(c.headcount) || 0, amount });
    if (MID_OFFICE_CATS.has(c.category)) d.midOffice += amount;
    else if (SUPPORT_CATS.has(c.category)) d.support += amount;
    else d.ownCost += amount;
  });

  Object.values(map).forEach((d) => {
    d.overhead = d.midOffice + d.support;
    d.cm1 = d.brokerage - d.ownCost;
    d.cm2 = d.cm1 - d.midOffice;
    d.profit = d.cm2 - d.support;
    d.margin = d.brokerage > 0 ? (d.profit / d.brokerage) * 100 : 0;
    d.clientCount = d.customers.length;
    d.customers.sort((a, b) => b.brokerage - a.brokerage);
    d.costs.sort((a, b) => b.amount - a.amount);
  });

  return map;
}
