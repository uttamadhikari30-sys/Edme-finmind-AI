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
  if (!done || addUp(months.slice(0, done)).planRev <= 0) return null;
  return addUp(expected(months, done));
}

/** The months still to come as the outlook sees them, the running month included, as in the latest estimate of the P&L. The year-end what-if starts here. */
export function expected(months: Totals[], done: number): Totals[] {
  const d = addUp(months.slice(0, done)), rev = share(d.rev, d.planRev) / 100, exp = d.planExp > 0 ? d.exp / d.planExp : 1;
  return months.map((m, i) => (i < done ? m : { ...m, rev: m.planRev * rev, exp: m.planExp * exp }));
}
/** The year with other revenue in the open months. Cost either stays as expected, or moves
 *  with revenue at the cost ratio of those months. */
export function whatIf(base: Totals[], done: number, rev: Record<number, number>, moves: boolean): Totals[] {
  const open = addUp(base.slice(done)), ratio = moves && open.rev > 0 ? open.exp / open.rev : 0;
  return base.map((m, i) => (i < done || rev[i] === undefined ? m : { ...m, rev: rev[i], exp: Math.max(0, m.exp + (rev[i] - m.rev) * ratio) }));
}
/** The revenue each open month needs for the year to end on its AOP. */
export function toReachAop(base: Totals[], done: number): Record<number, number> {
  const all = addUp(base), open = addUp(base.slice(done)), need = open.rev + all.planRev - all.rev, k = base.length - done;
  return Object.fromEntries(base.slice(done).map((m, j) => [done + j, Math.max(0, open.rev > 0 ? (m.rev * need) / open.rev : need / k)]));
}

const pair = (list: string[]) => list.slice(0, 2).join(" and ");
/** The period in a sentence: how far revenue is from its AOP and where that comes from. */
export function headline(t: Totals, rows: ({ name: string } & Totals)[], by: "vertical" | "month"): string {
  const gap = t.rev - t.planRev, pct = Math.abs((gap / t.planRev) * 100);
  if (pct < 0.05) return "Revenue earned is in line with AOP";
  const from = rows.map((r) => ({ name: r.name, v: r.rev - r.planRev })).filter((r) => (gap < 0 ? r.v < 0 : r.v > 0)).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).map((r) => r.name);
  const why = rows.length > 1 && from.length ? (by === "month" ? `, mainly in ${pair(from)}` : gap < 0 ? `, mainly in ${pair(from)}` : `, led by ${pair(from)}`) : "";
  return `Revenue earned is ${pct.toFixed(1)}% ${gap < 0 ? "below" : "above"} AOP${why}`;
}
/** What revenue and cost together did to EBITDA. */
export function profitLine(t: Totals): string {
  const r = t.rev - t.planRev, c = t.exp - t.planExp;
  if (Math.abs(r - c) < 1) return "EBITDA is in line with AOP.";
  if (r >= c) return r >= 0 ? (c <= 0 ? "EBITDA is above AOP, on higher revenue and lower cost." : "EBITDA is above AOP, because the added revenue exceeds the added cost.") : "EBITDA is still above AOP, because the saving in cost is larger than the revenue shortfall.";
  return r < 0 ? (c >= 0 ? "EBITDA is below AOP, on lower revenue and higher cost." : "EBITDA is below AOP, because the saving in cost is smaller than the revenue shortfall.") : "EBITDA is below AOP, because the added cost exceeds the added revenue.";
}
