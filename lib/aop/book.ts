/** This year's business of a vertical, client by client and product by product, from the
 *  policy list. It is what next year's AOP starts from. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { istDate } from "@/lib/dept-costs/timeline";

export type BookPolicy = { client_id: string | null; client: string | null; product_line_id: string; product: string; inception: string | null; expiry: string | null; premium: number; brokerage: number; /** Marked as not renewing. */ lost: boolean };
export type BookLine = {
  /** null: the smaller clients of the product, added together. */ client_id: string | null; clients: number;
  product_line_id: string; client: string; product: string;
  /** Premium of the year before. */ last: number;
  /** Premium of this year, April first: what was booked, and what is still due for renewal. */ months: number[];
  /** Of that, premium already marked as not renewing next year. */ lost: number;
  /** Brokerage on the premium of this year; on that of last year where there is none. */ brokerage: number;
};
export const OTHERS = "Other clients";
/** Clients named one by one; the rest are added together for each product. */
const NAMED = 60;
/** A policy that starts this close to an expiry is its renewal. */
const NEAR = 45, DAY = 864e5;
export const total = (a: number[]) => a.reduce((t, v) => t + v, 0);
/** What a line is worth: this year's premium, or last year's for a client with none. */
const worth = (l: BookLine) => total(l.months) || l.last;

/** `april` is the calendar year in which this year began. Pure, so it can be tested. */
export function bookOf(policies: BookPolicy[], april: number, today = istDate(), named = NAMED): BookLine[] {
  const monthOf = (day: number) => { const d = new Date(day * DAY); return (d.getUTCFullYear() - april) * 12 + d.getUTCMonth() - 3; }, dayOf = (d: string | null) => (d ? Date.parse(d) / DAY : NaN);
  // A renewal starts the day after the policy ends. One not yet in the list still counts in the month just ended, as lists arrive late.
  const from = Math.max(0, monthOf(dayOf(today)) - 1);
  type Part = { day: number; premium: number; brokerage: number };
  const by = new Map<string, { line: BookLine; booked: Part[]; due: Part[]; before: number }>();
  for (const p of policies) {
    const key = `${p.client_id}|${p.product_line_id}`, began = dayOf(p.inception), renews = dayOf(p.expiry) + 1, start = monthOf(began), next = monthOf(renews), part = { premium: p.premium, brokerage: p.brokerage };
    if (!by.has(key)) by.set(key, { line: { client_id: p.client_id, clients: 1, product_line_id: p.product_line_id, client: p.client ?? "Client not named", product: p.product, last: 0, months: Array(12).fill(0), lost: 0, brokerage: 0 }, booked: [], due: [], before: 0 });
    const c = by.get(key)!;
    if (start >= 0 && start < 12) { c.booked.push({ day: began, ...part }); if (p.lost) c.line.lost += p.premium; }
    else if (start >= -12 && start < 0) { c.line.last += p.premium; c.before += p.brokerage; }
    if (next >= from && next < 12 && !(start >= 0) && !p.lost) c.due.push({ day: renews, ...part });
  }
  const lines = [...by.values()].map(({ line, booked, due, before }) => {
    const free = [...booked], open = due.filter((d) => { const i = free.findIndex((b) => Math.abs(b.day - d.day) <= NEAR); if (i >= 0) free.splice(i, 1); return i < 0; });
    for (const p of [...booked, ...open]) { line.months[monthOf(p.day)] += p.premium; line.brokerage += p.brokerage; }
    if (!total(line.months)) line.brokerage = before;
    return line;
  }).filter((l) => worth(l) > 0);
  lines.sort((a, b) => Number(total(b.months) > 0) - Number(total(a.months) > 0) || b.brokerage - a.brokerage || a.client.localeCompare(b.client) || a.product.localeCompare(b.product));

  // Only this year's clients are grouped. A few lines over the limit are easier to read than an "Other clients" line.
  const live = lines.filter((l) => total(l.months) > 0), keep = new Set(live.filter((l) => l.client_id !== null).slice(0, live.length <= named * 1.25 ? undefined : named)), rest = new Map<string, BookLine>();
  for (const l of live) {
    if (keep.has(l)) continue;
    const o = rest.get(l.product_line_id) ?? { ...l, client_id: null, client: OTHERS, clients: 0, last: 0, months: Array(12).fill(0), lost: 0, brokerage: 0 };
    rest.set(l.product_line_id, { ...o, clients: o.clients + 1, last: o.last + l.last, months: o.months.map((v, i) => v + l.months[i]), lost: o.lost + l.lost, brokerage: o.brokerage + l.brokerage });
  }
  return [...keep, ...[...rest.values()].sort((a, b) => b.brokerage - a.brokerage), ...lines.filter((l) => total(l.months) === 0 && l.client_id !== null)];
}

/** `other` is the product a policy without one is counted under. */
export async function loadBook(supabase: SupabaseClient, orgId: string, unit: string, fy: string, other?: { id: string; code: string }): Promise<BookLine[]> {
  const april = Number(fy.slice(3, 7));
  const rows = await fetchAll<any>((a, b) =>
    supabase.from("policy_register").select("id, client_id, product_line_id, inception_date, expiry_date, premium, brokerage_pct, brokerage_amt, renewal_status, clients(name), product_lines(code)")
      .eq("org_id", orgId).eq("business_unit_id", unit).or(`inception_date.gte.${april - 1}-04-01,expiry_date.gte.${april}-03-31`).order("id").range(a, b));
  return bookOf(rows.filter((r) => r.product_line_id || other).map((r) => {
    const premium = Number(r.premium) || 0;
    return { client_id: r.client_id, client: r.clients?.name ?? null, product_line_id: r.product_line_id ?? other!.id, product: r.product_line_id ? r.product_lines?.code ?? "" : other!.code, inception: r.inception_date, expiry: r.expiry_date, premium, brokerage: Number(r.brokerage_amt) || (premium * (Number(r.brokerage_pct) || 0)) / 100, lost: r.renewal_status === "lost" };
  }), april);
}
