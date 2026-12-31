/**
 * Who placed business this year, who is new and who is gone, from the policy list
 * (policy_register). A policy counts in the year it starts. Clients and Client Acquisition
 * & Attrition both read it here, so they always agree.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fyFor } from "@/lib/dept-costs/model";
import { istDate } from "@/lib/dept-costs/timeline";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { ofUnits, type Only } from "@/lib/supabase/rows";

export type ClientPolicy = {
  client: string | null; product: string | null; from: string | null; to: string | null; premium: number; brokerage: number;
  /** open, renewed or lost, as marked in the policy list. */ status: string | null;
  /** The policy list itself calls it a renewal. */ renewal: boolean;
};
export type ClientState = "new" | "cross" | "renewal" | "due" | "lost" | "past" | "none";
export const CLIENT_STATE: Record<ClientState, { label: string; pill: string }> = {
  new: { label: "New", pill: "pill-green" },
  cross: { label: "Cross-sell", pill: "pill-gold" },
  renewal: { label: "Renewal", pill: "pill-navy" },
  due: { label: "Renewal due", pill: "pill-purple" },
  lost: { label: "Lost", pill: "pill-red" },
  past: { label: "Inactive", pill: "pill-plain" },
  none: { label: "No policy", pill: "pill-plain" },
};
export type ClientRow = {
  id: string; name: string; vertical: string; state: ClientState;
  /** Bought this year; `added` are those the client did not hold before. */ products: string[]; added: string[];
  premium: number; brokerage: number; /** Part of it from new clients and added products. */ gained: number;
  /** Brokerage of last year. */ last: number;
  /** When the policy still in force ends, for a client with none this year. */ due: string | null;
};

const move = (d: string, years: number, days: number) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCFullYear(x.getUTCFullYear() + years); x.setUTCDate(x.getUTCDate() + days); return x.toISOString().slice(0, 10); };

/** Pure, so it can be tested. A client with no policy this year is lost only when what they held
 *  has ended without a renewal; until then the renewal is due. */
export function clientBook(clients: { id: string; name: string; vertical: string }[], policies: ClientPolicy[], fy = fyFor(0), today = istDate()): ClientRow[] {
  const y = Number(fy.slice(3, 7)), start = `${y}-04-01`, end = `${y + 1}-03-31`, before = `${y - 1}-04-01`;
  type Held = ClientPolicy & { from: string; to: string };
  const by = new Map<string, Held[]>();
  for (const p of policies) {
    // A policy listed without one of its dates ran for a year; without both, it is this year's.
    const from = p.from ?? (p.to ? move(p.to, -1, 1) : today), key = p.client ?? "";
    if (!by.has(key)) by.set(key, []);
    by.get(key)!.push({ ...p, from, to: p.to ?? move(from, 1, -1) });
  }
  const known = new Set(clients.map((c) => c.id)), sum = (list: Held[], k: "premium" | "brokerage") => list.reduce((t, p) => t + p[k], 0);
  const unnamed = [...by.keys()].filter((id) => !known.has(id)).map((id) => ({ id: id || "none", key: id, name: "Client not named", vertical: "—" }));
  return [...clients.map((c) => ({ ...c, key: c.id })), ...unnamed].map(({ key, id, name, vertical }) => {
    const all = by.get(key) ?? [], now = all.filter((p) => p.from >= start && p.from <= end), old = all.filter((p) => p.from < start), last = old.filter((p) => p.from >= before);
    const held = new Set(old.map((p) => p.product)), products = [...new Set(now.flatMap((p) => p.product ?? []))];
    const isNew = !old.length && !now.some((p) => p.renewal), added = isNew ? products : old.length ? products.filter((x) => !held.has(x)) : [];
    const due = now.length ? null : all.filter((p) => p.to >= today && p.status !== "lost").map((p) => p.to).sort()[0] ?? null;
    const state: ClientState = now.length ? (isNew ? "new" : added.length ? "cross" : "renewal")
      : !all.length ? "none" : due ? "due" : old.some((p) => p.status === "renewed" && p.to >= before) ? "renewal" : last.length || old.some((p) => p.to >= start) ? "lost" : "past";
    return { id, name, vertical, state, products, added, premium: sum(now, "premium"), brokerage: sum(now, "brokerage"), gained: sum(isNew ? now : now.filter((p) => p.product && added.includes(p.product)), "brokerage"), last: sum(last, "brokerage"), due };
  });
}

/** `only` limits it to the verticals of a Business Head or Managing Director. */
export async function loadClients(supabase: SupabaseClient, orgId: string, only?: Only): Promise<ClientRow[]> {
  const [clients, policies] = await Promise.all([
    fetchAll<any>((a, b) => {
      const q = supabase.from("clients").select("id, name, business_units(code, name)").eq("org_id", orgId);
      return ofUnits(q, only).order("name").order("id").range(a, b);
    }),
    fetchAll<any>((a, b) => {
      const q = supabase.from("policy_register").select("id, client_id, inception_date, expiry_date, premium, brokerage_amt, renewal_status, business_type, business_type_demo, product_lines(code)").eq("org_id", orgId);
      return ofUnits(q, only).order("id").range(a, b);
    }),
  ]);
  return clientBook(
    clients.map((c) => ({ id: c.id, name: c.name, vertical: c.business_units ? `${c.business_units.code} · ${c.business_units.name}` : "—" })),
    policies.map((p) => ({ client: p.client_id, product: p.product_lines?.code ?? null, from: p.inception_date, to: p.expiry_date, premium: Number(p.premium) || 0, brokerage: Number(p.brokerage_amt) || 0, status: p.renewal_status, renewal: p.business_type === "renewal" && !p.business_type_demo })),
  );
}
