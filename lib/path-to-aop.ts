/** Path to AOP: what the renewals still due this year will bring, against what each
 *  vertical still has to earn. It reads the policy register and the figures of
 *  lib/performance.ts; it stores nothing. New business is never estimated: it is what is
 *  left over once the renewals are counted. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { ofUnits, type Only } from "@/lib/supabase/rows";
import { istDate } from "@/lib/dept-costs/timeline";

/** Shown for a policy without a client. */
export const NO_CLIENT = "Client not named";
export type Renewal = { id: string; unit: string; clientId: string; client: string; expiry: string; /** Brokerage in rupees. */ amount: number; /** 0 to 1. */ chance: number; status: "open" | "renewed" | "lost"; product?: string | null };
/** Revenue of the months that have ended, and the AOP of the full year. */
export type PathUnit = { id: string; name: string; actual: number; aop: number };

/** From the first month that has not ended to 31 March. */
export function monthsLeft(ended: number, today = istDate()): { from: string; to: string } {
  const y = Number(today.slice(0, 4)) - (today.slice(5, 7) < "04" ? 1 : 0), m = 3 + Math.min(11, ended);
  return { from: `${y + Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, "0")}-01`, to: `${y + 1}-03-31` };
}

export async function loadRenewals(supabase: SupabaseClient, orgId: string, { from, to }: { from: string; to: string }, only?: Only | null): Promise<{ renewals: Renewal[]; sample: boolean }> {
  const rows = await fetchAll<any>((a, b) => {
    const q = supabase.from("policy_register").select("id, is_sample, client_id, expiry_date, brokerage_amt, renewal_status, renewal_probability, business_unit_id, clients(name), product_lines(name)")
      .eq("org_id", orgId).gte("expiry_date", from).lte("expiry_date", to);
    return ofUnits(q, only).order("id", { ascending: true }).range(a, b);
  });
  return {
    sample: rows.some((r) => r.is_sample),
    renewals: rows.filter((r) => r.business_unit_id && Number(r.brokerage_amt) > 0).map((r) => ({
      id: r.id, unit: r.business_unit_id, clientId: r.client_id ?? r.id, client: r.clients?.name ?? NO_CLIENT, expiry: r.expiry_date, amount: Number(r.brokerage_amt),
      chance: Math.max(0, Math.min(1, (Number(r.renewal_probability) || 0) / 100)), status: r.renewal_status === "renewed" || r.renewal_status === "lost" ? r.renewal_status : "open", product: r.product_lines?.name ?? null,
    })),
  };
}

export type Path = {
  actual: number; aop: number;
  /** AOP less the actual to date; never below zero. */ required: number;
  /** Already renewed, counted in full. */ renewed: number;
  /** Still open, each at its chance of renewal. */ likely: number;
  /** What the open ones would add if every one renewed. */ atRisk: number;
  lost: number;
  /** Actual + renewed + likely. */ outlook: number;
  /** What new business must bring to reach the AOP. */ missing: number;
};
export function pathOf(units: PathUnit[], renewals: Renewal[]): Path {
  const ids = new Set(units.map((u) => u.id)), mine = renewals.filter((r) => ids.has(r.unit));
  const sum = (s: Renewal["status"], f: (r: Renewal) => number) => mine.reduce((t, r) => (r.status === s ? t + f(r) : t), 0);
  const actual = units.reduce((t, u) => t + u.actual, 0), aop = units.reduce((t, u) => t + u.aop, 0);
  const renewed = sum("renewed", (r) => r.amount), likely = sum("open", (r) => r.amount * r.chance), outlook = actual + renewed + likely;
  return { actual, aop, required: Math.max(0, aop - actual), renewed, likely, atRisk: sum("open", (r) => r.amount * (1 - r.chance)), lost: sum("lost", (r) => r.amount), outlook, missing: Math.max(0, aop - outlook) };
}

export type ClientRow = { key: string; clientId: string; client: string; unit: string; policies: number; expiry: string; amount: number; chance: number; /** Revenue added, over what is already counted, if all of it renews. */ adds: number };
/** Open renewals by client, the ones that close the most of the gap first. */
export function clientsOf(units: PathUnit[], renewals: Renewal[]): ClientRow[] {
  const ids = new Set(units.map((u) => u.id)), by = new Map<string, ClientRow>();
  for (const r of renewals) {
    if (r.status !== "open" || !ids.has(r.unit)) continue;
    const key = `${r.unit}|${r.clientId}`, c = by.get(key) ?? { key, clientId: r.clientId, client: r.client, unit: r.unit, policies: 0, expiry: r.expiry, amount: 0, chance: 0, adds: 0 };
    c.policies++; c.amount += r.amount; c.adds += r.amount * (1 - r.chance); c.expiry = r.expiry < c.expiry ? r.expiry : c.expiry;
    c.chance = 1 - c.adds / c.amount; // weighted by brokerage
    by.set(key, c);
  }
  return [...by.values()].sort((a, b) => b.adds - a.adds || a.expiry.localeCompare(b.expiry) || a.key.localeCompare(b.key));
}
