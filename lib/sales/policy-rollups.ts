/**
 * Policy-book rollups — Branch / Industry / Geography / Vertical / Team revenue
 * from policy_register ⋈ clients. Revenue = brokerage, GWP = premium. YoY is
 * inception-date based (last 365 days vs the prior 365). Server-side only.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";

export type PolicyRow = {
  premium: number;
  brokerage: number;
  inception: string | null;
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
  teams: { id: string; name: string; code: string; leader_name: string | null }[];
  bus: { id: string; name: string; team_id: string | null }[];
  productLines: { id: string; name: string }[];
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
  newRev: number; // non-renewed brokerage (new business)
  renewRev: number; // renewed brokerage
};

const DAY = 86400000;

export async function loadSalesData(supabase: SupabaseClient, orgId: string): Promise<SalesData> {
  const [rowsRaw, { data: branches }, { data: teams }, { data: bus }, { data: productLines }] = await Promise.all([
    fetchAll((from, to) =>
      supabase
        .from("policy_register")
        .select(
          `premium, brokerage_amt, inception_date, renewal_status, business_unit_id, product_line_id, client_id, clients!inner(industry, state, branch_id)`
        )
        .eq("org_id", orgId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
    supabase.from("branches").select("id, name, code, city, state").eq("org_id", orgId).order("sort_order"),
    supabase.from("sales_teams").select("id, name, code, leader_name").eq("org_id", orgId).order("sort_order"),
    supabase.from("business_units").select("id, name, team_id").eq("org_id", orgId).order("code"),
    supabase.from("product_lines").select("id, name").eq("org_id", orgId).order("name"),
  ]);

  const rows: PolicyRow[] = (rowsRaw ?? []).map((r: any) => ({
    premium: Number(r.premium) || 0,
    brokerage: Number(r.brokerage_amt) || 0,
    inception: r.inception_date ?? null,
    renewal_status: r.renewal_status ?? null,
    business_unit_id: r.business_unit_id ?? null,
    product_line_id: r.product_line_id ?? null,
    client_id: r.client_id ?? null,
    industry: r.clients?.industry ?? null,
    state: r.clients?.state ?? null,
    branch_id: r.clients?.branch_id ?? null,
  }));

  return {
    rows,
    branches: (branches as any[]) ?? [],
    teams: (teams as any[]) ?? [],
    bus: (bus as any[]) ?? [],
    productLines: (productLines as any[]) ?? [],
  };
}

/** Group policy rows into ranked rollups by a key, with YoY and new/renewal split. */
export function rollup(
  rows: PolicyRow[],
  keyOf: (r: PolicyRow) => string | null,
  labelOf: (key: string) => string
): Rollup[] {
  const now = Date.now();
  const curFrom = now - 365 * DAY;
  const prevFrom = now - 730 * DAY;
  const map = new Map<string, { rev: number; gwp: number; pol: number; clients: Set<string>; prev: number; newR: number; renR: number }>();

  for (const r of rows) {
    const k = keyOf(r);
    if (!k) continue;
    let g = map.get(k);
    if (!g) {
      g = { rev: 0, gwp: 0, pol: 0, clients: new Set(), prev: 0, newR: 0, renR: 0 };
      map.set(k, g);
    }
    const t = r.inception ? new Date(r.inception).getTime() : now;
    const isCurrent = t >= curFrom;
    const isPrev = t >= prevFrom && t < curFrom;
    if (isCurrent) {
      g.rev += r.brokerage;
      g.gwp += r.premium;
      g.pol += 1;
      if (r.client_id) g.clients.add(r.client_id);
      if (r.renewal_status === "renewed") g.renR += r.brokerage;
      else g.newR += r.brokerage;
    } else if (isPrev) {
      g.prev += r.brokerage;
    }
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
export function totals(rows: PolicyRow[]) {
  const all = rollup(rows, () => "all", () => "All");
  return all[0] ?? { revenue: 0, gwp: 0, policies: 0, clients: 0, yieldPct: 0, revPrev: 0, growthPct: 0, newRev: 0, renewRev: 0, key: "all", label: "All" };
}
