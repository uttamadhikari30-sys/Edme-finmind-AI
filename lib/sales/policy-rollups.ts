/**
 * Policy-book rollups — Branch / Industry / Geography / Vertical revenue from
 * policy_register ⋈ clients. The policy book supplies the MIX; each sales head
 * is scaled to its posted ledger revenue, so every sales page ties to the P&L.
 * Windows are inception-date based (last 365 days vs the 365 before).
 * Server-side only.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { annualRevenue, getHeadValues } from "@/lib/pl/head-data";
import { computeHead } from "@/lib/pl/head-structure";

export type PolicyRow = {
  premium: number;
  brokerage: number;
  window: "current" | "prior" | null;
  /** The month the policy started, "2026-11". */
  month: string | null;
  business_type: "new" | "renewal" | null;
  renewal_status: string | null;
  business_unit_id: string | null;
  product_line_id: string | null;
  client_id: string | null;
  industry: string | null;
  state: string | null;
  branch_id: string | null;
};

export type SalesData = {
  rows: PolicyRow[];
  branches: { id: string; name: string; code: string; city: string | null; state: string | null }[];
  bus: { id: string; code: string; name: string; reporting_unit_id: string | null }[];
  productLines: { id: string; code: string; name: string }[];
  /** Posted ledger revenue per sales head (₹) — the control total. */
  ledgerByBu: Record<string, number>;
  /** Raw policy-book brokerage in the current window, before scaling (₹). */
  bookCurrent: number;
  businessTypeDemo: boolean;
};

export type Rollup = {
  key: string;
  label: string;
  revenue: number; // brokerage ₹
  gwp: number; // premium ₹
  policies: number;
  clients: number;
  yieldPct: number; // brokerage / premium
  revPrev: number;
  growthPct: number;
  newRev: number; // policies tagged New
  renewRev: number; // policies tagged Renewal
};

const DAY = 86400000;
const ALL_MONTHS = Array.from({ length: 12 }, (_, i) => i);

/** Prior-year revenue as a ratio of this year's, from the MIS P&L model. */
export function priorYearRatio(): number {
  return computeHead(getHeadValues("mis_py", ALL_MONTHS)).REV_TOTAL / annualRevenue("mis_actual");
}

/** Posted ledger revenue per business unit (₹). */
export async function loadRevenueByBu(supabase: SupabaseClient, orgId: string): Promise<Record<string, number>> {
  const lines = await fetchAll((from, to) =>
    supabase
      .from("journal_entry_lines")
      .select(`id, business_unit_id, debit_amount, credit_amount, chart_of_accounts!inner(account_type), journal_entries!inner(status, org_id)`)
      .eq("chart_of_accounts.account_type", "revenue")
      .eq("journal_entries.status", "posted")
      .eq("journal_entries.org_id", orgId)
      .order("id", { ascending: true })
      .range(from, to)
  );
  const out: Record<string, number> = {};
  for (const r of lines as any[]) {
    if (!r.business_unit_id) continue;
    out[r.business_unit_id] = (out[r.business_unit_id] ?? 0) + Number(r.credit_amount) - Number(r.debit_amount);
  }
  return out;
}

export async function loadSalesData(supabase: SupabaseClient, orgId: string): Promise<SalesData> {
  const [rowsRaw, ledgerByBu, { data: branches }, { data: bus }, { data: productLines }] = await Promise.all([
    fetchAll((from, to) =>
      supabase
        .from("policy_register")
        .select(
          `premium, brokerage_amt, inception_date, renewal_status, business_type, business_type_demo, business_unit_id, product_line_id, client_id, clients!inner(industry, state, branch_id)`
        )
        .eq("org_id", orgId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    loadRevenueByBu(supabase, orgId),
    supabase.from("branches").select("id, name, code, city, state").eq("org_id", orgId).order("sort_order"),
    supabase.from("business_units").select("id, code, name, reporting_unit_id").eq("org_id", orgId).order("code"),
    supabase.from("product_lines").select("id, code, name").eq("org_id", orgId).order("sort_order"),
  ]);

  const now = Date.now();
  const windowOf = (d: string | null): PolicyRow["window"] => {
    const t = d ? new Date(d).getTime() : now;
    if (t >= now - 365 * DAY) return "current";
    return t >= now - 730 * DAY ? "prior" : null;
  };

  const rows: PolicyRow[] = (rowsRaw as any[]).map((r) => ({
    premium: Number(r.premium) || 0,
    brokerage: Number(r.brokerage_amt) || 0,
    window: windowOf(r.inception_date ?? null),
    month: r.inception_date ? String(r.inception_date).slice(0, 7) : null,
    business_type: r.business_type ?? null,
    renewal_status: r.renewal_status ?? null,
    business_unit_id: r.business_unit_id ?? null,
    product_line_id: r.product_line_id ?? null,
    client_id: r.client_id ?? null,
    industry: r.clients?.industry ?? null,
    state: r.clients?.state ?? null,
    branch_id: r.clients?.branch_id ?? null,
  }));

  // Scale each head's book to its ledger revenue (prior window → prior-year P&L).
  const book: Record<string, { current: number; prior: number }> = {};
  let bookCurrent = 0;
  for (const r of rows) {
    if (!r.window || !r.business_unit_id) continue;
    (book[r.business_unit_id] ??= { current: 0, prior: 0 })[r.window] += r.brokerage;
    if (r.window === "current") bookCurrent += r.brokerage;
  }
  const py = priorYearRatio();
  for (const r of rows) {
    if (!r.window || !r.business_unit_id) continue;
    const control = ledgerByBu[r.business_unit_id];
    const base = book[r.business_unit_id][r.window];
    if (!control || control <= 0 || base <= 0) continue; // no ledger yet → leave the book as is
    const f = (r.window === "current" ? control : control * py) / base;
    r.brokerage *= f;
    r.premium *= f;
  }

  return {
    rows,
    branches: (branches as any[]) ?? [],
    bus: (bus as any[]) ?? [],
    productLines: (productLines as any[]) ?? [],
    ledgerByBu,
    bookCurrent,
    businessTypeDemo: (rowsRaw as any[]).some((r) => r.business_type_demo),
  };
}

/** Group policy rows into ranked rollups by a key, with YoY and new/renewal split. */
export function rollup(rows: PolicyRow[], keyOf: (r: PolicyRow) => string | null, labelOf: (key: string) => string): Rollup[] {
  const map = new Map<string, { rev: number; gwp: number; pol: number; clients: Set<string>; prev: number; newR: number; renR: number }>();

  for (const r of rows) {
    const k = keyOf(r);
    if (!k || !r.window) continue;
    let g = map.get(k);
    if (!g) {
      g = { rev: 0, gwp: 0, pol: 0, clients: new Set(), prev: 0, newR: 0, renR: 0 };
      map.set(k, g);
    }
    if (r.window === "prior") {
      g.prev += r.brokerage;
      continue;
    }
    g.rev += r.brokerage;
    g.gwp += r.premium;
    g.pol += 1;
    if (r.client_id) g.clients.add(r.client_id);
    if (r.business_type === "new") g.newR += r.brokerage;
    else if (r.business_type === "renewal") g.renR += r.brokerage;
  }

  const out: Rollup[] = [];
  for (const [key, g] of map) {
    out.push({
      key,
      label: labelOf(key),
      revenue: g.rev,
      gwp: g.gwp,
      policies: g.pol,
      clients: g.clients.size,
      yieldPct: g.gwp > 0 ? (g.rev / g.gwp) * 100 : 0,
      revPrev: g.prev,
      growthPct: g.prev > 0 ? ((g.rev - g.prev) / g.prev) * 100 : 0,
      newRev: g.newR,
      renewRev: g.renR,
    });
  }
  return out.sort((a, b) => b.revenue - a.revenue);
}

/** Company totals over the current 365-day window. */
export function totals(rows: PolicyRow[]): Rollup {
  return (
    rollup(rows, () => "all", () => "All")[0] ?? {
      key: "all", label: "All", revenue: 0, gwp: 0, policies: 0, clients: 0, yieldPct: 0, revPrev: 0, growthPct: 0, newRev: 0, renewRev: 0,
    }
  );
}
