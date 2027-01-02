/**
 * Policy-book rollups — Branch / Industry / Geography / Vertical revenue from
 * policy_register ⋈ clients. The policy book supplies the MIX; the revenue of each
 * sales head is its posted ledger revenue for the same months, so every sales page
 * ties to the P&L. Revenue with no policy behind it is kept, as "Not tagged".
 * Premium and yield stay as the policy register has them.
 * Policies count in the month they start, against the same months a year earlier.
 * Server-side only.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { rowsOf } from "@/lib/supabase/rows";
import { spanLabel } from "@/lib/dashboard-year";
import { istDate } from "@/lib/dept-costs/timeline";
import { loadMonths } from "@/lib/periods";
import { NOT_TAGGED } from "@/lib/sales/data-cuts";

export type PolicyRow = {
  premium: number;
  /** Its part of the ledger revenue of its sales head. */
  brokerage: number;
  /** Brokerage in the policy register itself. */
  booked: number;
  /** 1, or 0 for ledger revenue that has no policy behind it. */
  count: number;
  window: "current" | "prior" | null;
  /** The month the policy started, "2026-11". */
  month: string | null;
  business_type: "new" | "renewal" | null;
  renewal_status: string | null;
  business_unit_id: string | null;
  product_line_id: string | null;
  client_id: string | null;
  client: string | null;
  industry: string | null;
  state: string | null;
  branch_id: string | null;
};

export type SalesData = {
  rows: PolicyRow[];
  branches: { id: string; name: string; code: string; city: string | null; state: string | null }[];
  bus: { id: string; code: string; name: string; reporting_unit_id: string | null }[];
  productLines: { id: string; code: string; name: string }[];
  /** The months covered, such as "Apr to Nov 2026". */
  label: string;
  /** Ledger revenue of those months per sales head (₹) — the control total. */
  ledgerByBu: Record<string, number>;
  /** Raw policy-book brokerage of those months, before scaling (₹). */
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
  yieldPct: number; // brokerage / premium, both as in the policy register
  revPrev: number;
  growthPct: number;
  newRev: number; // policies tagged New
  renewRev: number; // policies tagged Renewal
};

const DAY = 86400000;

type Month = { id: string; period_label: string; start_date: string; end_date: string };
/** The months behind a sales page: the same ones for the ledger and for the policies. */
export type SalesWindow = { ids: string[]; from: string; to: string; label: string };
/** "twelve": the twelve months up to the last posted one, or as many of them as the ledger
 *  holds. "year": the posted months of this year (`posted`). null while there are none. */
export function salesWindow(all: Month[], posted: Month[], span: "twelve" | "year", today = istDate()): SalesWindow | null {
  const april = `${Number(today.slice(0, 4)) - (today.slice(5, 7) < "04" ? 1 : 0)}-04-01`, sorted = [...all].sort((a, b) => a.start_date.localeCompare(b.start_date));
  const last = posted.at(-1) ?? (span === "twelve" ? sorted.filter((p) => p.end_date < april).at(-1) : undefined);
  if (!last) return null;
  const [y, m] = last.start_date.split("-").map(Number), first = span === "year" ? april : new Date(Date.UTC(y, m - 12, 1)).toISOString().slice(0, 10);
  const months = sorted.filter((p) => p.start_date >= first && p.start_date <= last.start_date);
  return { ids: months.map((p) => p.id), from: months[0].start_date, to: last.end_date, label: spanLabel(months.map((p) => ({ label: p.period_label, state: "done" as const })), [0, months.length - 1]) };
}
const yearBefore = (d: string) => `${Number(d.slice(0, 4)) - 1}${d.slice(4)}`;
/** Which window a start date falls in. A policy without one counts as current. */
export function windowOf(w: Pick<SalesWindow, "from" | "to">, start: string | null): PolicyRow["window"] {
  const d = start?.slice(0, 10);
  return !d || (d >= w.from && d <= w.to) ? "current" : d >= yearBefore(w.from) && d <= yearBefore(w.to) ? "prior" : null;
}

/** Posted ledger revenue per business unit over the given months (₹); "" holds what has none. */
async function loadRevenueByBu(supabase: SupabaseClient, orgId: string, periodIds: string[]): Promise<Record<string, number>> {
  if (!periodIds.length) return {};
  const lines = await fetchAll((from, to) =>
    supabase
      .from("journal_entry_lines")
      .select(`id, business_unit_id, debit_amount, credit_amount, chart_of_accounts!inner(account_type), journal_entries!inner(status, org_id, period_id)`)
      .eq("chart_of_accounts.account_type", "revenue")
      .eq("journal_entries.status", "posted")
      .eq("journal_entries.org_id", orgId)
      .in("journal_entries.period_id", periodIds)
      .order("id", { ascending: true })
      .range(from, to)
  );
  const out: Record<string, number> = {};
  for (const r of lines as any[]) {
    const k = r.business_unit_id ?? "";
    out[k] = (out[k] ?? 0) + Number(r.credit_amount) - Number(r.debit_amount);
  }
  return out;
}

/** `fy` asks for another year than the current one. */
export async function loadSalesData(supabase: SupabaseClient, orgId: string, span: "twelve" | "year" = "twelve", fy?: string): Promise<SalesData> {
  const [{ ended }, periods] = await Promise.all([
    loadMonths(supabase, orgId, fy),
    supabase.from("fiscal_periods").select("id, period_label, start_date, end_date").eq("org_id", orgId),
  ]);
  const all = rowsOf<Month>(periods), today = fy ? `${Number(fy.slice(3, 7)) + 1}-03-31` : istDate(), w = salesWindow(all, ended, span, today);
  // Before the first month is posted there is no ledger to follow: the policies of the last year are shown as they are.
  const dates = w ?? (span === "twelve" ? { from: new Date(Date.parse(today) - 365 * DAY).toISOString().slice(0, 10), to: today } : null);
  const [rowsRaw, revenue, branches, bus, productLines] = await Promise.all([
    fetchAll((from, to) =>
      supabase
        .from("policy_register")
        .select(
          `premium, brokerage_amt, inception_date, renewal_status, business_type, business_type_demo, business_unit_id, product_line_id, client_id, clients(name, industry, state, branch_id)`
        )
        .eq("org_id", orgId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    loadRevenueByBu(supabase, orgId, w?.ids ?? []),
    supabase.from("branches").select("id, name, code, city, state").eq("org_id", orgId).order("sort_order"),
    supabase.from("business_units").select("id, code, name, reporting_unit_id").eq("org_id", orgId).order("code"),
    supabase.from("product_lines").select("id, code, name").eq("org_id", orgId).order("sort_order"),
  ]);

  const rows: PolicyRow[] = (rowsRaw as any[]).map((r) => ({
    premium: Number(r.premium) || 0,
    brokerage: Number(r.brokerage_amt) || 0,
    booked: Number(r.brokerage_amt) || 0,
    count: 1,
    window: dates ? windowOf(dates, r.inception_date ?? null) : null,
    month: r.inception_date ? String(r.inception_date).slice(0, 7) : null,
    business_type: r.business_type ?? null,
    renewal_status: r.renewal_status ?? null,
    business_unit_id: r.business_unit_id ?? null,
    product_line_id: r.product_line_id ?? null,
    client_id: r.client_id ?? null,
    client: r.clients?.name ?? null,
    industry: r.clients?.industry ?? null,
    state: r.clients?.state ?? null,
    branch_id: r.clients?.branch_id ?? null,
  }));

  // Scale the brokerage of each head to its ledger revenue. Last year's policies take the
  // same factor, so growth is the growth in the policy register. Premium is not scaled.
  const book: Record<string, number> = {};
  for (const r of rows) if (r.window === "current") book[r.business_unit_id ?? ""] = (book[r.business_unit_id ?? ""] ?? 0) + r.brokerage;
  if (w) {
    for (const r of rows) {
      const id = r.business_unit_id ?? "";
      if (r.window && book[id] > 0) r.brokerage *= Math.max(0, revenue[id] ?? 0) / book[id];
    }
    for (const [id, v] of Object.entries(revenue))
      if (v > 0 && !(book[id] > 0))
        rows.push({ premium: 0, brokerage: v, booked: 0, count: 0, window: "current", month: null, business_type: null, renewal_status: null, business_unit_id: id || null, product_line_id: null, client_id: null, client: null, industry: null, state: null, branch_id: null });
  }
  const { "": _, ...ledgerByBu } = revenue;

  return {
    rows,
    branches: rowsOf(branches),
    bus: rowsOf(bus),
    productLines: rowsOf(productLines),
    label: w?.label ?? (span === "twelve" ? "the last 12 months" : "no month posted yet"),
    ledgerByBu,
    bookCurrent: Object.values(book).reduce((t, v) => t + v, 0),
    businessTypeDemo: (rowsRaw as any[]).some((r) => r.business_type_demo),
  };
}

/** Group policy rows into ranked rollups by a key, with YoY and new/renewal split. Policies
 *  without the key are one row at the end, so the rows always add up to the total. */
export function rollup(rows: PolicyRow[], keyOf: (r: PolicyRow) => string | null, labelOf: (key: string) => string): Rollup[] {
  const map = new Map<string, { rev: number; gwp: number; booked: number; pol: number; clients: Set<string>; prev: number; newR: number; renR: number }>();

  for (const r of rows) {
    const k = keyOf(r) || NOT_TAGGED;
    if (!r.window) continue;
    let g = map.get(k);
    if (!g) {
      g = { rev: 0, gwp: 0, booked: 0, pol: 0, clients: new Set(), prev: 0, newR: 0, renR: 0 };
      map.set(k, g);
    }
    if (r.window === "prior") {
      g.prev += r.brokerage;
      continue;
    }
    g.rev += r.brokerage;
    g.gwp += r.premium;
    g.booked += r.booked;
    g.pol += r.count;
    if (r.client_id) g.clients.add(r.client_id);
    if (r.business_type === "new") g.newR += r.brokerage;
    else if (r.business_type === "renewal") g.renR += r.brokerage;
  }

  const out: Rollup[] = [];
  for (const [key, g] of map) {
    out.push({
      key,
      label: key === NOT_TAGGED ? NOT_TAGGED : labelOf(key),
      revenue: g.rev,
      gwp: g.gwp,
      policies: g.pol,
      clients: g.clients.size,
      yieldPct: g.gwp > 0 ? (g.booked / g.gwp) * 100 : 0,
      revPrev: g.prev,
      growthPct: g.prev > 0 ? ((g.rev - g.prev) / g.prev) * 100 : 0,
      newRev: g.newR,
      renewRev: g.renR,
    });
  }
  return out.sort((a, b) => Number(a.key === NOT_TAGGED) - Number(b.key === NOT_TAGGED) || b.revenue - a.revenue);
}

/** Company totals over the months covered. */
export function totals(rows: PolicyRow[]): Rollup {
  return (
    rollup(rows, () => "all", () => "All")[0] ?? {
      key: "all", label: "All", revenue: 0, gwp: 0, policies: 0, clients: 0, yieldPct: 0, revPrev: 0, growthPct: 0, newRev: 0, renewRev: 0,
    }
  );
}
