/**
 * Distribution fees: what the Retail verticals pay their distributors out of their revenue. Revenue is gross on every page;
 * what is left after the fees is net revenue, in MIS Actual, the Latest Estimate and the AOP alike.
 *
 * A fee that is posted to the ledger, or is a line of the AOP, counts as it is. Where a Retail vertical has none in a month
 * it is the rate of the Rule Engine on the revenue of that month, in full. It comes on top of cost that people have
 * entered. Sample cost gives way to it, as far as that goes.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { RULES_FROM } from "@/lib/allocation/model";
import { rowsOf } from "@/lib/supabase/rows";
import { FEES, kindOf } from "./kinds";

/** The account the fees are posted to, and the name under which their rate is kept with the cost settings. */
export const FEES_CODE = "5050", FEES_LEAF = "DIST_FEES";
/** `rate` is a percentage of revenue, null while none is set. `units` are the verticals that pay it. */
export type Fees = { rate: (fy: string) => number | null; units: Set<string> };

export async function loadFees(supabase: SupabaseClient, orgId: string): Promise<Fees> {
  const [saved, teams, verticals] = await Promise.all([
    supabase.from("cost_config").select("profile, pct_of_rev").eq("org_id", orgId).eq("leaf_code", FEES_LEAF),
    supabase.from("reporting_units").select("id").eq("org_id", orgId).eq("layer", "retail"),
    supabase.from("business_units").select("id, reporting_unit_id").eq("org_id", orgId),
  ]);
  const by = new Map(rowsOf<{ profile: string; pct_of_rev: unknown }>(saved).map((r) => [r.profile, Number(r.pct_of_rev) || 0])), retail = new Set(rowsOf<{ id: string }>(teams).map((t) => t.id));
  return {
    // From the first year of the Rule Engine on it is the one of the coming year. The years before keep theirs.
    rate: (fy) => (fy >= RULES_FROM ? by.get("plan") : undefined) ?? by.get("actual") ?? null,
    units: new Set(rowsOf<{ id: string; reporting_unit_id: string | null }>(verticals).filter((u) => u.reporting_unit_id && retail.has(u.reporting_unit_id)).map((u) => u.id)),
  };
}

const ACCOUNT = { account_code: FEES_CODE, account_name: FEES, account_type: "expense" };
type Shape = { period: (l: any) => string; /** Above zero: revenue. */ net: (l: any) => number; sample: (l: any) => boolean; fee: (like: any, amount: number) => any; part: (l: any, by: number) => any };
function place(lines: any[], fees: Fees, fy: string, s: Shape): any[] {
  const rate = fees.rate(fy);
  if (!rate) return lines;
  const months = new Map<string, { like: any; revenue: number; sample: number; has: boolean }>(), key = (l: any) => `${l.business_unit_id}|${s.period(l)}`, of = (l: any) => kindOf(l.chart_of_accounts.account_name, l.chart_of_accounts.account_type);
  for (const l of lines) {
    const k = fees.units.has(l.business_unit_id) ? of(l) : null;
    if (!k) continue;
    if (!months.has(key(l))) months.set(key(l), { like: l, revenue: 0, sample: 0, has: false });
    const m = months.get(key(l))!;
    if (k === "sales" || k === "consult") m.revenue += s.net(l);
    else if (k === "fees") m.has = true;
    else if (s.sample(l)) m.sample -= s.net(l);
  }
  const due = new Map([...months].filter(([, m]) => !m.has && m.revenue > 0).map(([k, m]) => { const fee = (m.revenue * rate) / 100; return [k, { like: m.like, fee, left: m.sample > 0 ? Math.max(0, 1 - fee / m.sample) : 1 }]; }));
  return [
    ...lines.map((l) => { const d = due.get(key(l)), k = d && d.left < 1 ? of(l) : null; return k && k !== "sales" && k !== "consult" && s.sample(l) ? s.part(l, d!.left) : l; }),
    ...[...due.values()].map((d) => s.fee(d.like, d.fee)),
  ];
}
const n = (v: unknown) => Number(v) || 0;
/** Ledger lines of a year with the fee of every month that has none posted. A line that no person has posted is a sample. */
export const feesInLedger = (lines: any[], fees: Fees, fy: string): any[] => place(lines, fees, fy, {
  period: (l) => l.journal_entries.period_id, net: (l) => n(l.credit_amount) - n(l.debit_amount), sample: (l) => !l.journal_entries.created_by,
  fee: (l, v) => ({ debit_amount: v, credit_amount: 0, business_unit_id: l.business_unit_id, chart_of_accounts: ACCOUNT, journal_entries: { ...l.journal_entries, created_by: "rule" } }),
  part: (l, by) => ({ ...l, debit_amount: n(l.debit_amount) * by, credit_amount: n(l.credit_amount) * by }),
});
/** The same for the lines of an AOP in MIS. `sample`: no person has loaded or approved it. */
export const feesInPlan = (lines: any[], fees: Fees, fy: string, sample: boolean): any[] => place(lines, fees, fy, {
  period: (l) => l.period_id, net: (l) => (l.chart_of_accounts.account_type === "revenue" ? n(l.amount) : -n(l.amount)), sample: () => sample,
  fee: (l, v) => ({ amount: v, business_unit_id: l.business_unit_id, period_id: l.period_id, chart_of_accounts: ACCOUNT, fiscal_periods: l.fiscal_periods }),
  part: (l, by) => ({ ...l, amount: n(l.amount) * by }),
});
