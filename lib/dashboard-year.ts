/** This year month by month, for the dashboard: revenue and cost against the AOP,
 *  for each vertical. Loaded once; the page adds it up for whatever is chosen. The
 *  AOP and the "year to date" follow lib/performance.ts, so every page agrees. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { ofUnits, type Only } from "@/lib/supabase/rows";
import { postedMonths, yearToDate } from "@/lib/periods";
import { istDate } from "@/lib/dept-costs/timeline";
import { fyFor } from "@/lib/dept-costs/model";
import { yearBeside } from "@/lib/aop/plan-year";
import { enteredRevenue, estimateOf } from "@/lib/estimate";
import { accountName, frozenIn, groupedIn, loadMonthCost, withFrozen } from "@/lib/pl/month-cost";

/** due: the month has ended and its books are not posted yet. */
export type YearMonth = { label: string; state: "done" | "due" | "running" | "ahead"; /** Signed off in Month Close. */ final?: boolean };
/** Twelve amounts each, April first. id is null for amounts posted without a vertical. */
export type UnitYear = { id: string | null; rev: number[]; exp: number[]; planRev: number[]; planExp: number[]; /** Revenue its Business Head entered for a month; null where none was. */ typed?: (number | null)[] };
export type CostYear = { unit: string | null; name: string; v: number[]; /** Its AOP. */ plan: number[] };
/** Months whose revenue or cost still holds sample entries: posted, but by no one. */
export type Sample = { rev: boolean[]; exp: boolean[] };
export type Year = { fy: string; months: YearMonth[]; units: UnitYear[]; costs: CostYear[]; sample: Sample };

/** The posted ledger lines, the AOP lines and the Business Heads' own estimates of this year.
 *  The dashboard and the P&L statements both start here, so they cannot disagree. A month that Finance has
 *  frozen has the cost entered for it in the ledger's place (lib/pl/month-cost.ts).
 *  `before` adds last year's ledger, where there is one. */
export async function loadLines(supabase: SupabaseClient, orgId: string, only?: Only, o: { /** Also the ledger of the year before. */ before?: boolean; /** Another year than the current one. */ fy?: string; /** Who is asking, when `supabase` is not theirs. */ asker?: SupabaseClient } = {}) {
  const fy = o.fy ?? fyFor(0);
  const [periodsQ, known, budgetQ] = await Promise.all([
    supabase.from("fiscal_periods").select("id, period_label, start_date, end_date, status").eq("org_id", orgId),
    postedMonths(o.asker ?? supabase),
    supabase.from("budgets").select("id").eq("org_id", orgId).eq("fiscal_year", fy).order("created_at", { ascending: false }).limit(1),
  ]);
  if (periodsQ.error) throw periodsQ.error;
  if (budgetQ.error) throw budgetQ.error;
  const periods = (periodsQ.data as any[]) ?? [], { year } = yearToDate(periods, undefined, undefined, fy);
  const inYear = (label: string) => {
    const y = Number(label.slice(3, 7));
    return periods.filter((p) => p.start_date >= `${y}-04-01` && p.start_date <= `${y + 1}-03-31`).sort((a, b) => a.start_date.localeCompare(b.start_date));
  };
  const priorYear = o.before ? inYear(yearBeside(fy, -1)) : [];
  const posted = (ids: string[]) =>
    ids.length
      ? fetchAll<any>((a, b) => {
          const q = supabase
            .from("journal_entry_lines")
            .select("id, debit_amount, credit_amount, business_unit_id, chart_of_accounts!inner(account_name, account_type), journal_entries!inner(status, org_id, period_id, created_by)")
            .eq("journal_entries.status", "posted").eq("journal_entries.org_id", orgId)
            .in("journal_entries.period_id", ids);
          return ofUnits(q, only).order("id", { ascending: true }).range(a, b);
        })
      : Promise.resolve([] as any[]);
  const estimates = () => fetchAll<any>((a, b) => {
    const q = supabase.from("le_forecast_lines").select("id, business_unit_id, period_label, premium, brokerage_pct, conversion_pct, pipeline").eq("org_id", orgId).eq("fiscal_year", fy);
    return ofUnits(q, only).order("id", { ascending: true }).range(a, b);
  });
  const [ledger, plan, priorLedger, le, cost] = await Promise.all([
    posted(year.map((p) => p.id)), aopLines(supabase, budgetQ.data?.[0]?.id, only), posted(priorYear.map((p) => p.id)), estimates(),
    loadMonthCost(supabase, { only, server: o.asker && orgId }),
  ]);
  /** What Business Heads entered for a month, in rupees of revenue. */
  const entered = le.map((l) => ({ unit: l.business_unit_id as string, month: l.period_label as string, revenue: enteredRevenue(l) }));
  const { endedIds, current } = yearToDate(periods, istDate(), known, fy);
  return {
    fy, year, endedIds, current, plan, entered, priorYear, ledger: withFrozen(ledger, year, cost), priorLedger: withFrozen(priorLedger, priorYear, cost),
    /** The entered cost by month, the months of this year whose non payroll cost and whose payroll is frozen, and the accounts that are one line for it. */
    cost, frozen: frozenIn(year, cost), payroll: frozenIn(year, cost, true), grouped: groupedIn(year, cost),
  };
}

/** The lines of an AOP in MIS. */
export const aopLines = (supabase: SupabaseClient, budgetId?: string, only?: Only): Promise<any[]> =>
  budgetId
    ? fetchAll<any>((a, b) => {
        const q = supabase.from("budget_lines").select("id, amount, business_unit_id, period_id, chart_of_accounts!inner(account_code, account_name, account_type), fiscal_periods!inner(start_date)").eq("budget_id", budgetId);
        return ofUnits(q, only).order("id", { ascending: true }).range(a, b);
      })
    : Promise.resolve([]);

export async function loadYear(supabase: SupabaseClient, orgId: string, only?: Only, ofYear?: string): Promise<Year> {
  const { fy, year, endedIds, current, ledger, plan, entered, grouped } = await loadLines(supabase, orgId, only, { fy: ofYear }), today = istDate();
  const at = new Map(year.map((p, i) => [p.id, i]));

  const none = () => year.map(() => 0);
  const units = new Map<string | null, UnitYear>(), costs = new Map<string, CostYear>();
  const unit = (id: string | null) => {
    if (!units.has(id)) units.set(id, { id, rev: none(), exp: none(), planRev: none(), planExp: none() });
    return units.get(id)!;
  };
  const cost = (id: string | null, account: { account_name: string; account_type: string }) => {
    const name = accountName(account, grouped), k = `${id}|${name}`;
    if (!costs.has(k)) costs.set(k, { unit: id, name, v: none(), plan: none() });
    return costs.get(k)!;
  };
  const sample: Sample = { rev: year.map(() => false), exp: year.map(() => false) };
  for (const r of ledger) {
    const i = at.get(r.journal_entries.period_id), c = r.chart_of_accounts, net = (Number(r.credit_amount) || 0) - (Number(r.debit_amount) || 0);
    if (i === undefined) continue;
    if (!r.journal_entries.created_by && (c.account_type === "revenue" || c.account_type === "expense")) sample[c.account_type === "revenue" ? "rev" : "exp"][i] = true;
    if (c.account_type === "revenue") unit(r.business_unit_id).rev[i] += net;
    else if (c.account_type === "expense") {
      unit(r.business_unit_id).exp[i] -= net;
      cost(r.business_unit_id, c).v[i] -= net;
    }
  }
  for (const r of plan) {
    const i = at.get(r.period_id), t = r.chart_of_accounts.account_type;
    if (i === undefined) continue;
    if (t === "revenue") unit(r.business_unit_id).planRev[i] += Number(r.amount) || 0;
    else if (t === "expense") {
      unit(r.business_unit_id).planExp[i] += Number(r.amount) || 0;
      cost(r.business_unit_id, r.chart_of_accounts).plan[i] += Number(r.amount) || 0;
    }
  }
  for (const e of entered) {
    const i = year.findIndex((p) => p.period_label === e.month);
    if (i >= 0) (unit(e.unit).typed ??= year.map(() => null))[i] = e.revenue;
  }
  return {
    fy,
    months: year.map((p) => ({ label: p.period_label, state: endedIds.has(p.id) ? "done" : p.id === current?.id ? "running" : p.end_date < today ? "due" : "ahead", final: p.status === "closed" })),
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
  const ended = all.filter((i) => months[i].state === "done"), live = all.filter((i) => months[i].state === "running" || months[i].state === "due"), open = all.filter((i) => months[i].state !== "done");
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
/** Added up month after month: the totals as they stood at the end of each. */
export const cumulative = (list: Totals[]): Totals[] => list.map((_, i) => addUp(list.slice(0, i + 1)));
export const addUp = (list: Totals[]): Totals => list.reduce((t, m) => ({ rev: t.rev + m.rev, exp: t.exp + m.exp, planRev: t.planRev + m.planRev, planExp: t.planExp + m.planExp }), { rev: 0, exp: 0, planRev: 0, planExp: 0 });

const NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** Revenue against the AOP in days. The AOP runs day by day from the first of the chosen months: `days` is how long
 *  after those months it reaches the revenue earned (below zero: before they end), and `date` is when. null without
 *  an AOP, or with more revenue than the AOP of the rest of the year. */
export function aopDays(months: YearMonth[], at: number[], revenue: number, plan: number[]): { days: number; date: string } | null {
  const length = (i: number) => { const [m, y] = months[i].label.split(" "); return new Date(Date.UTC(Number(y), NAMES.indexOf(m) + 1, 0)).getUTCDate(); };
  if (!at.length || at.reduce((t, i) => t + plan[i], 0) <= 0) return null;
  let left = Math.max(0, revenue), gone = -at.reduce((t, i) => t + length(i), 0);
  for (let i = at[0]; i < months.length; i++) {
    const p = Math.max(0, plan[i]), n = length(i);
    if (p > 0 && left <= p) return { days: gone + (left / p) * n, date: `${Math.max(1, Math.ceil((left / p) * n - 1e-9))} ${months[i].label}` };
    left -= p; gone += n;
  }
  return null;
}

/** Year end by the Latest Estimate (lib/estimate.ts). null until a month has ended, or
 *  when there is no AOP to go by. */
export function outlook(units: UnitYear[], done: number): Totals | null {
  if (!done || units.reduce((t, u) => t + u.planRev.slice(0, done).reduce((s, v) => s + v, 0), 0) <= 0) return null;
  return addUp(expected(units, done));
}

/** The year month by month with the Latest Estimate in the months still open, the running month included. The year-end what-if starts here. */
export function expected(units: UnitYear[], done: number): Totals[] {
  return byMonth(units.map((u) => ({ ...u, ...estimateOf(u, done) })), units[0]?.rev.length ?? 0);
}
/** How many of the open months the Business Heads entered themselves, and out of how many. */
export function enteredMonths(units: UnitYear[], done: number): { entered: number; of: number } {
  const mine = units.filter((u) => u.id && u.planRev.some((v) => v > 0));
  return { entered: mine.reduce((t, u) => t + (u.typed ?? []).filter((v, i) => i >= done && v !== null).length, 0), of: mine.reduce((t, u) => t + u.rev.length - done, 0) };
}
/** Each cost account of the chosen verticals, with the Latest Estimate in the open months: the
 *  estimated cost of a vertical is split over its accounts as its AOP is, or as its actual where
 *  it has none, so the accounts always add up to it. */
export function costLines(costs: CostYear[], units: UnitYear[], done: number): { name: string; v: number[]; plan: number[] }[] {
  const out = new Map<string, { name: string; v: number[]; plan: number[] }>(), spent = (c: CostYear) => c.v.slice(0, done).reduce((t, v) => t + v, 0);
  for (const u of units) {
    const mine = costs.filter((c) => c.unit === u.id), exp = estimateOf(u, done).exp, all = mine.reduce((t, c) => t + spent(c), 0);
    const planned = u.rev.map((_, i) => mine.reduce((t, c) => t + c.plan[i], 0));
    for (const c of mine) {
      if (!out.has(c.name)) out.set(c.name, { name: c.name, v: c.v.map(() => 0), plan: c.v.map(() => 0) });
      const row = out.get(c.name)!;
      c.v.forEach((v, i) => {
        row.v[i] += i < done ? v : planned[i] > 0 ? (exp[i] * c.plan[i]) / planned[i] : all > 0 ? (exp[i] * spent(c)) / all : 0;
        row.plan[i] += c.plan[i];
      });
    }
  }
  return [...out.values()].sort((a, b) => b.v.reduce((t, x) => t + x, 0) - a.v.reduce((t, x) => t + x, 0));
}
/** How close a Business Head's own estimates came to the actual, over the ended months that have one. */
export function accuracyOf(u: UnitYear, done: number): { months: number; off: number } | null {
  const had = (u.typed ?? []).flatMap((v, i) => (i < done && v !== null ? [{ v, actual: u.rev[i] }] : [])), actual = had.reduce((t, x) => t + x.actual, 0);
  return had.length && actual > 0 ? { months: had.length, off: (had.reduce((t, x) => t + Math.abs(x.v - x.actual), 0) / actual) * 100 } : null;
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
