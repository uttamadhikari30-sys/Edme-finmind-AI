/** The ledger and the AOP, month by month for each vertical, in the shape the P&L
 *  statements need. Read by the same loader as the dashboard, so both show one figure. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { loadLines } from "@/lib/dashboard-year";
import { loadVerticalShares } from "@/lib/pl/shares";
import { fyFor } from "@/lib/dept-costs/model";

/** What the accounts tell us: two kinds of revenue and three kinds of cost. */
export const KINDS = ["sales", "consult", "pay", "travel", "other"] as const;
export type Kind = (typeof KINDS)[number];
/** Twelve amounts of each kind, April first, in rupees. */
export type Amounts = Record<Kind, number[]>;

export type UnitBook = {
  /** null: posted without a vertical. */
  id: string | null;
  actual: Amounts;
  aop: Amounts;
  /** Last year's ledger and next year's approved AOP, where there are any. */
  prior?: Amounts;
  next?: Amounts;
  /** Fraction of company revenue. */
  share: number;
  /** From the policy register: New as a fraction of brokerage, and brokerage as a fraction of premium. */
  newShare: number;
  yield: number;
};
export type Books = {
  fy: string;
  months: string[];
  /** Months that have ended. */
  done: number;
  /** A month under way that already has postings. */
  running: number | null;
  /** How a full-year amount falls over the months. */
  phase: number[];
  units: UnitBook[];
  /** False for a Business Head, who receives their own vertical only. */
  whole: boolean;
};

/** Used only for a vertical that has no policy in the register. */
export const NO_POLICIES = { newShare: 36 / 88, yield: 0.152 };

/** The kind an account belongs to, by its name. */
export function kindOf(name: string, type: string): Kind | null {
  if (type === "revenue") return /advis|consult/i.test(name) ? "consult" : "sales";
  if (type !== "expense") return null;
  if (/travel|convey/i.test(name)) return "travel";
  return /salar|wage|payroll|bonus|incentive|gratuity|provident|\bpf\b|\besic?\b|staff|employee|ltip/i.test(name) ? "pay" : "other";
}

const DAY = 86400000;
const blank = (): Amounts => Object.fromEntries(KINDS.map((k) => [k, Array(12).fill(0)])) as Amounts;
export const sumOf = (a: number[]) => a.reduce((t, v) => t + v, 0);

/** Pass `onlyUnit` for a Business Head: nothing about another vertical is read. */
export async function loadBooks(supabase: SupabaseClient, orgId: string, onlyUnit?: string): Promise<Books> {
  const since = new Date(Date.now() - 365 * DAY).toISOString().slice(0, 10);
  const [l, shares, policies] = await Promise.all([
    loadLines(supabase, orgId, onlyUnit, true),
    loadVerticalShares(supabase),
    fetchAll<any>((a, b) => {
      const q = supabase.from("policy_register").select("id, business_unit_id, business_type, brokerage_amt, premium").eq("org_id", orgId).or(`inception_date.gte.${since},inception_date.is.null`);
      return (onlyUnit ? q.eq("business_unit_id", onlyUnit) : q).order("id", { ascending: true }).range(a, b);
    }),
  ]);

  const register = new Map<string, { brokerage: number; premium: number; fresh: number; tagged: number }>();
  for (const p of policies) {
    if (!p.business_unit_id) continue;
    const r = register.get(p.business_unit_id) ?? { brokerage: 0, premium: 0, fresh: 0, tagged: 0 }, v = Number(p.brokerage_amt) || 0;
    r.brokerage += v;
    r.premium += Number(p.premium) || 0;
    if (p.business_type === "new") r.fresh += v;
    if (p.business_type === "new" || p.business_type === "renewal") r.tagged += v;
    register.set(p.business_unit_id, r);
  }

  const units = new Map<string | null, UnitBook>();
  const unit = (id: string | null) => {
    if (!units.has(id)) {
      const r = id ? register.get(id) : undefined;
      units.set(id, {
        id, actual: blank(), aop: blank(), share: id ? shares[id] ?? 0 : 0,
        newShare: r && r.tagged > 0 ? r.fresh / r.tagged : NO_POLICIES.newShare,
        yield: r && r.brokerage > 0 && r.premium > 0 ? r.brokerage / r.premium : NO_POLICIES.yield,
      });
    }
    return units.get(id)!;
  };
  /** April is 0, whichever months have been opened. */
  const monthOf = (year: { id: string; start_date: string }[]) => new Map(year.map((p) => [p.id, (Number(p.start_date.slice(5, 7)) + 8) % 12]));
  const post = (rows: any[], at: Map<string, number>, into: "actual" | "prior") => {
    for (const r of rows) {
      const i = at.get(r.journal_entries.period_id), k = kindOf(r.chart_of_accounts.account_name, r.chart_of_accounts.account_type);
      if (i === undefined || !k) continue;
      const net = (Number(r.credit_amount) || 0) - (Number(r.debit_amount) || 0);
      (unit(r.business_unit_id)[into] ??= blank())[k][i] += r.chart_of_accounts.account_type === "revenue" ? net : -net;
    }
  };
  const plan = (rows: any[], at: Map<string, number>, into: "aop" | "next") => {
    for (const r of rows) {
      const i = at.get(r.period_id), k = kindOf(r.chart_of_accounts.account_name, r.chart_of_accounts.account_type);
      if (i !== undefined && k) (unit(r.business_unit_id)[into] ??= blank())[k][i] += Number(r.amount) || 0;
    }
  };
  const at = monthOf(l.year);
  post(l.ledger, at, "actual");
  post(l.priorLedger, monthOf(l.priorYear), "prior");
  plan(l.plan, at, "aop");
  plan(l.nextPlan, monthOf(l.nextYear), "next");

  const list = [...units.values()], perMonth = Array.from({ length: 12 }, (_, m) => list.reduce((t, u) => t + u.aop.sales[m] + u.aop.consult[m], 0)), year = sumOf(perMonth);
  const open = l.current ? at.get(l.current.id)! : null, live = open !== null && list.some((u) => KINDS.some((k) => u.actual[k][open]));
  const first = Number(fyFor(0).slice(3, 7));
  return {
    fy: l.fy,
    months: Array.from({ length: 12 }, (_, m) => `${["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"][m]} ${m < 9 ? first : first + 1}`),
    done: l.endedIds.size,
    running: live ? open : null,
    phase: year > 0 ? perMonth.map((v) => v / year) : perMonth.map(() => 1 / 12),
    units: list,
    whole: !onlyUnit,
  };
}
