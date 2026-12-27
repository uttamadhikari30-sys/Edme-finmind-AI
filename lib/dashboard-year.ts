/** This year month by month, for the dashboard: revenue and cost against the AOP,
 *  for each vertical. Loaded once; the page adds it up for whatever is chosen. The
 *  AOP and the "year to date" follow lib/performance.ts, so every page agrees. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { yearToDate } from "@/lib/periods";
import { fyFor } from "@/lib/dept-costs/model";

export type YearMonth = { label: string; state: "done" | "running" | "ahead" };
/** Twelve amounts each, April first. id is null for amounts posted without a vertical. */
export type UnitYear = { id: string | null; rev: number[]; exp: number[]; planRev: number[]; planExp: number[] };
export type CostYear = { unit: string | null; name: string; v: number[] };
/** Months whose revenue or cost still holds sample entries: posted, but by no one. */
export type Sample = { rev: boolean[]; exp: boolean[] };
export type Year = { fy: string; months: YearMonth[]; units: UnitYear[]; costs: CostYear[]; sample: Sample };

/** The posted ledger lines and the AOP lines of this year. The dashboard and the P&L
 *  statements both start here, so they cannot disagree. `around` adds last year's ledger
 *  and next year's AOP, where there are any. */
export async function loadLines(supabase: SupabaseClient, orgId: string, onlyUnit?: string, around = false) {
  const fy = fyFor(0), nextFy = fyFor(1);
  const [periodsQ, budgetQ] = await Promise.all([
    supabase.from("fiscal_periods").select("id, period_label, start_date, end_date").eq("org_id", orgId),
    supabase.from("budgets").select("id, fiscal_year").eq("org_id", orgId).in("fiscal_year", around ? [fy, nextFy] : [fy]).order("created_at", { ascending: false }),
  ]);
  if (periodsQ.error) throw periodsQ.error;
  if (budgetQ.error) throw budgetQ.error;
  const periods = (periodsQ.data as any[]) ?? [], { year, endedIds, current } = yearToDate(periods);
  const inYear = (label: string) => {
    const y = Number(label.slice(3, 7));
    return periods.filter((p) => p.start_date >= `${y}-04-01` && p.start_date <= `${y + 1}-03-31`).sort((a, b) => a.start_date.localeCompare(b.start_date));
  };
  const priorYear = around ? inYear(fyFor(-1)) : [], nextYear = around ? inYear(nextFy) : [];
  const budgetOf = (label: string) => ((budgetQ.data as any[]) ?? []).find((b) => b.fiscal_year === label)?.id as string | undefined;
  const posted = (ids: string[]) =>
    ids.length
      ? fetchAll<any>((a, b) => {
          const q = supabase
            .from("journal_entry_lines")
            .select("id, debit_amount, credit_amount, business_unit_id, chart_of_accounts!inner(account_name, account_type), journal_entries!inner(status, org_id, period_id, created_by)")
            .eq("journal_entries.status", "posted").eq("journal_entries.org_id", orgId)
            .in("journal_entries.period_id", ids);
          return (onlyUnit ? q.eq("business_unit_id", onlyUnit) : q).order("id", { ascending: true }).range(a, b);
        })
      : Promise.resolve([] as any[]);
  const planned = (budgetId?: string) =>
    budgetId
      ? fetchAll<any>((a, b) => {
          const q = supabase.from("budget_lines").select("id, amount, business_unit_id, period_id, chart_of_accounts!inner(account_name, account_type)").eq("budget_id", budgetId);
          return (onlyUnit ? q.eq("business_unit_id", onlyUnit) : q).order("id", { ascending: true }).range(a, b);
        })
      : Promise.resolve([] as any[]);
  const [ledger, plan, priorLedger, nextPlan] = await Promise.all([posted(year.map((p) => p.id)), planned(budgetOf(fy)), posted(priorYear.map((p) => p.id)), planned(around ? budgetOf(nextFy) : undefined)]);
  return { fy, year, endedIds, current, ledger, plan, priorYear, priorLedger, nextYear, nextPlan };
}

export async function loadYear(supabase: SupabaseClient, orgId: string, onlyUnit?: string): Promise<Year> {
  const { fy, year, endedIds, current, ledger, plan } = await loadLines(supabase, orgId, onlyUnit);
  const at = new Map(year.map((p, i) => [p.id, i]));

  const none = () => year.map(() => 0);
  const units = new Map<string | null, UnitYear>(), costs = new Map<string, CostYear>();
  const unit = (id: string | null) => {
    if (!units.has(id)) units.set(id, { id, rev: none(), exp: none(), planRev: none(), planExp: none() });
    return units.get(id)!;
  };
  const sample: Sample = { rev: year.map(() => false), exp: year.map(() => false) };
  for (const r of ledger) {
    const i = at.get(r.journal_entries.period_id), c = r.chart_of_accounts, net = (Number(r.credit_amount) || 0) - (Number(r.debit_amount) || 0);
    if (i === undefined) continue;
    if (!r.journal_entries.created_by && (c.account_type === "revenue" || c.account_type === "expense")) sample[c.account_type === "revenue" ? "rev" : "exp"][i] = true;
    if (c.account_type === "revenue") unit(r.business_unit_id).rev[i] += net;
    else if (c.account_type === "expense") {
      unit(r.business_unit_id).exp[i] -= net;
      const k = `${r.business_unit_id}|${c.account_name}`;
      if (!costs.has(k)) costs.set(k, { unit: r.business_unit_id, name: c.account_name, v: none() });
      costs.get(k)!.v[i] -= net;
    }
  }
  for (const r of plan) {
    const i = at.get(r.period_id), t = r.chart_of_accounts.account_type;
    if (i === undefined) continue;
    if (t === "revenue") unit(r.business_unit_id).planRev[i] += Number(r.amount) || 0;
    else if (t === "expense") unit(r.business_unit_id).planExp[i] += Number(r.amount) || 0;
  }
  return {
    fy,
    months: year.map((p) => ({ label: p.period_label, state: endedIds.has(p.id) ? "done" : p.id === current?.id ? "running" : "ahead" })),
    units: [...units.values()], costs: [...costs.values()], sample,
  };
}

export type Totals = { rev: number; exp: number; planRev: number; planExp: number };
export const ebitda = (t: Totals) => t.rev - t.exp;
export const planEbitda = (t: Totals) => t.planRev - t.planExp;
/** First and last month of a chosen period, April being 0. */
export type Span = [number, number];

/** "Nov 2026", "Apr to Nov 2026" or "Dec 2026 to Feb 2027". */
export function spanLabel(months: YearMonth[], [a, b]: Span): string {
  const from = months[a]?.label ?? "", to = months[b]?.label ?? "", [m, y] = from.split(" ");
  return a === b ? to : `${y === to.split(" ")[1] ? m : from} to ${to}`;
}

/** The months to count for a choice; null is the year to date. Only months that have
 *  ended are compared with the AOP, so a quarter that is under way counts those and names
 *  the rest. With none ended it is the running month, or the AOP of the months ahead. */
export function inPeriod(months: YearMonth[], span: Span | null): { at: number[]; mode: "actual" | "running" | "plan"; label: string; waiting: string } {
  const done = months.filter((m) => m.state === "done").length;
  const [a, b] = span ?? [0, Math.max(0, done - 1)];
  const all = months.map((_, i) => i).filter((i) => i >= a && i <= b);
  const ended = all.filter((i) => months[i].state === "done"), live = all.filter((i) => months[i].state === "running"), open = all.filter((i) => months[i].state !== "done");
  const at = ended.length ? ended : live.length ? live : all, name = (l: number[]) => (l.length ? spanLabel(months, [l[0], l[l.length - 1]]) : "");
  return { at, mode: ended.length ? "actual" : live.length ? "running" : "plan", label: name(at), waiting: ended.length ? name(open) : live.length ? name(open.filter((i) => !live.includes(i))) : "" };
}

/** Policies of the last year by vertical, start month (April being 0, null before April), line of business and state. */
export type Book = { unit: string; month: number | null; product: string | null; state: string | null; revenue: number }[];

/** The policies behind the revenue of the chosen months. They supply the split only: each
 *  vertical adds up to its revenue in the ledger, so the mix agrees with the rest of the page.
 *  A vertical with no policy starting in those months keeps its split for the whole year. */
export function mixOf(book: Book, units: UnitYear[], at: number[]): Book {
  return units.flatMap((u) => {
    const all = book.filter((b) => b.unit === u.id), then = all.filter((b) => b.month !== null && at.includes(b.month)), rows = then.some((b) => b.revenue > 0) ? then : all;
    const rev = at.reduce((t, i) => t + u.rev[i], 0), sum = rows.reduce((t, b) => t + b.revenue, 0);
    return rev > 0 && sum > 0 ? rows.map((b) => ({ ...b, revenue: (b.revenue * rev) / sum })) : [];
  });
}

export const share = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

/** The chosen verticals added together, month by month. */
export function byMonth(units: UnitYear[], n: number): Totals[] {
  return Array.from({ length: n }, (_, i) => units.reduce((t, u) => ({ rev: t.rev + u.rev[i], exp: t.exp + u.exp[i], planRev: t.planRev + u.planRev[i], planExp: t.planExp + u.planExp[i] }), { rev: 0, exp: 0, planRev: 0, planExp: 0 }));
}
export const addUp = (list: Totals[]): Totals => list.reduce((t, m) => ({ rev: t.rev + m.rev, exp: t.exp + m.exp, planRev: t.planRev + m.planRev, planExp: t.planExp + m.planExp }), { rev: 0, exp: 0, planRev: 0, planExp: 0 });

/** Year end, if the months still to come achieve their AOP at the rate seen so far.
 *  null until a month has ended, or when there is no AOP to go by. */
export function outlook(months: Totals[], done: number): Totals | null {
  const d = addUp(months.slice(0, done)), rest = addUp(months.slice(done));
  if (!done || d.planRev <= 0) return null;
  const all = addUp(months);
  return { ...all, rev: d.rev + rest.planRev * (d.rev / d.planRev), exp: d.exp + rest.planExp * (d.planExp > 0 ? d.exp / d.planExp : 1) };
}
