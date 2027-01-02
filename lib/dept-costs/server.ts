/** Server-side reads for department costs. Row security decides what comes back: a department login receives its own
 *  department, a head the ones they approve, and a Business Head the Sales Team cost of their vertical. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { planYear } from "@/lib/aop/plan-year";
import { createAdminClient } from "@/lib/supabase/admin";
import { dbMessage } from "@/lib/supabase/message";
import { rowsOf } from "@/lib/supabase/rows";
import { actualYears, enteredHere, fyFor, parseSheet, seesMonths, sheetKey, unitOf, type Actor, type Sheet, type StoredLine, type Vertical } from "@/lib/dept-costs/model";
import type { Added, Estimate, Renamed } from "@/lib/dept-costs/one-sheet";
import type { Was } from "@/lib/dept-costs/review";
import type { Stand } from "@/lib/dept-costs/import-file";
import { actualDue, aopDue, istDate, toSubmit, type Deadline, type MonthDays } from "@/lib/dept-costs/timeline";
import { kindOf, type CostKind } from "@/lib/pl/kinds";
import { unitLabel } from "@/lib/scope";

export async function getActor(supabase: SupabaseClient): Promise<(Actor & { orgId: string; person: string }) | null> {
  const rows = rowsOf(await supabase.rpc("fn_dept_actor"));
  const a = rows[0];
  if (!a) return null;
  const departments = rows.map((r) => r.department).filter(Boolean);
  return { kind: a.kind, department: departments.length === 1 ? departments[0] : null, departments, orgId: a.org_id, person: a.person ?? "" };
}

/** Everyone here reads the names of the verticals. Their codes are read beside them, which a department's login may not. */
export async function loadVerticals(supabase: SupabaseClient): Promise<Vertical[]> {
  const [names, units] = await Promise.all([supabase.rpc("fn_dept_verticals"), supabase.from("business_units").select("id, code")]);
  const codes = new Map(((units.data as any[]) ?? []).map((u) => [u.id as string, u.code as string]));
  return rowsOf(names).map((v) => { const code = (v.code ?? codes.get(v.id)) as string | undefined; return { id: v.id, name: unitLabel({ name: v.name, code }), code }; });
}

export async function loadLines(supabase: SupabaseClient, orgId: string, years: string[]): Promise<StoredLine[]> {
  const rows = await fetchAll((from, to) =>
    supabase
      .from("dept_cost_lines")
      .select("*")
      .eq("org_id", orgId)
      .in("fiscal_year", years)
      .order("department")
      .order("sort")
      .order("id")
      .range(from, to)
  );
  return ((rows as any[]) ?? []).map((r) => ({ ...stored(r), id: r.id }));
}
const stored = (r: any): StoredLine => ({
  department: r.department, fiscal_year: r.fiscal_year, vendor_name: r.vendor_name, expense_head: r.expense_head, amount_inr: Number(r.amount_inr),
  allocation: r.allocation, business_unit_id: r.business_unit_id, remarks: r.remarks, source_key: r.source_key ?? null,
});

/** Each line's actual to date, without its months: what a department, its head and the CEO see (029). */
async function loadToDate(supabase: SupabaseClient, fy: string): Promise<StoredLine[]> {
  const rows = await fetchAll((from, to) => supabase.rpc("fn_dept_year_actual", { p_fy: fy }).order("department").order("fiscal_year").order("sort").order("vendor_name").range(from, to));
  return ((rows as any[]) ?? []).map(stored);
}

/** What was changed during a year: party names, and the expenses added to it. */
export async function loadChanges(supabase: SupabaseClient, orgId: string, years: string[]): Promise<{ names: Renamed[]; added: Added[] }> {
  const [names, added] = await Promise.all([
    fetchAll((from, to) => supabase.from("dept_cost_names").select("department, fiscal_year, line_key, vendor_name").eq("org_id", orgId).in("fiscal_year", years).order("department").order("fiscal_year").order("line_key").range(from, to)),
    fetchAll((from, to) => supabase.from("dept_cost_added").select("*").eq("org_id", orgId).in("fiscal_year", years).order("created_at").order("id").range(from, to)),
  ]);
  return {
    names: (names as Renamed[]) ?? [],
    added: ((added as any[]) ?? []).map((r) => ({
      id: r.id, department: r.department, fiscal_year: r.fiscal_year, vendor_name: r.vendor_name, expense_head: r.expense_head, allocation: r.allocation, business_unit_id: r.business_unit_id, remarks: r.remarks,
      rest_inr: r.rest_inr === null ? null : Number(r.rest_inr), rest_from: r.rest_from, by_name: r.by_name,
    })),
  };
}

/** The months Finance has frozen: from then on they are in the P&L. */
export type Freeze = { fiscal_year: string; by_name: string | null; at: string };
export const loadFreezes = async (supabase: SupabaseClient, orgId: string) =>
  rowsOf<Freeze>((await supabase.from("dept_cost_freezes").select("fiscal_year, by_name, at").eq("org_id", orgId).order("fiscal_year")) as any);

/** The months of these years, and whether Month Close has signed them off. */
const loadPeriods = async (supabase: SupabaseClient, orgId: string, years: string[]) =>
  rowsOf(await supabase.from("fiscal_periods").select("id, start_date, status").eq("org_id", orgId)).flatMap((p) => {
    const day = new Date(`${p.start_date}T00:00:00Z`), fy = fyFor(0, day), month = ((day.getUTCMonth() + 9) % 12) + 1;
    return years.includes(fy) ? [{ id: p.id as string, fy, month, closed: p.status === "closed" }] : [];
  });

/** What an import of this year's sheet finds here. */
export async function loadStand(supabase: SupabaseClient, orgId: string, fy: string): Promise<Stand> {
  const keys = Array.from({ length: 12 }, (_, i) => sheetKey(fy, i + 1));
  const [lines, changes, freezes, periods, typed, sheets] = await Promise.all([
    loadLines(supabase, orgId, [fy, ...keys]), loadChanges(supabase, orgId, [fy]), loadFreezes(supabase, orgId), loadPeriods(supabase, orgId, [fy]),
    supabase.from("dept_cost_sheets").select("fiscal_year").eq("org_id", orgId).in("fiscal_year", keys).not("edited_at", "is", null),
    supabase.from("dept_cost_sheets").select("department, fiscal_year, status, loaded").eq("org_id", orgId).eq("fiscal_year", fy),
  ]);
  const locked = new Set([...freezes.map((f) => f.fiscal_year), ...periods.filter((p) => p.closed).map((p) => sheetKey(fy, p.month))]), hand = new Set(rowsOf(typed).map((s) => s.fiscal_year));
  const months = (of: Set<string>) => keys.flatMap((k, i) => (of.has(k) ? [i + 1] : []));
  return { lines, ...changes, locked: months(locked), typed: months(hand), own: enteredHere(rowsOf<Sheet>(sheets as any), lines, fy) };
}

/** For Finance: the non-payroll cost in the ledger by month, which a freeze replaces in the P&L, and the months
 *  signed off in Month Close. `kind` asks for payroll instead. */
export type Ledger = { cost: Record<string, number[]>; closed: string[] };
export async function loadLedger(supabase: SupabaseClient, orgId: string, years: string[], kind: CostKind = "other"): Promise<Ledger> {
  const periods = await loadPeriods(supabase, orgId, years);
  const at = new Map(periods.map((p) => [p.id, p])), cost = Object.fromEntries(years.map((y) => [y, Array(12).fill(0) as number[]]));
  const rows = periods.length ? await fetchAll<any>((from, to) =>
    supabase.from("journal_entry_lines").select("id, debit_amount, credit_amount, chart_of_accounts!inner(account_name, account_type), journal_entries!inner(status, org_id, period_id)")
      .eq("journal_entries.status", "posted").eq("journal_entries.org_id", orgId).eq("chart_of_accounts.account_type", "expense").in("journal_entries.period_id", periods.map((p) => p.id)).order("id").range(from, to)) : [];
  for (const r of rows) {
    const p = at.get(r.journal_entries.period_id);
    if (p && kindOf(r.chart_of_accounts.account_name, "expense") === kind) cost[p.fy][p.month - 1] += (Number(r.debit_amount) || 0) - (Number(r.credit_amount) || 0);
  }
  return { cost, closed: periods.filter((p) => p.closed).map((p) => sheetKey(p.fy, p.month)) };
}

/** What departments typed for the months left of this year, kept with next year's AOP. */
export async function loadEstimates(supabase: SupabaseClient, orgId: string, fy: string): Promise<Estimate[]> {
  const rows = await fetchAll((from, to) =>
    supabase.from("dept_cost_estimates").select("department, line_key, from_month, amount_inr").eq("org_id", orgId).eq("fiscal_year", fy).order("department").order("line_key").range(from, to)
  );
  return ((rows as any[]) ?? []).map((r) => ({ department: r.department, line_key: r.line_key, from_month: Number(r.from_month), amount_inr: Number(r.amount_inr) }));
}

/** Next year's AOP of each sheet as it was submitted, to show what was changed since. */
const loadSubmitted = async (supabase: SupabaseClient, orgId: string, fy: string): Promise<Record<string, Was[]>> =>
  Object.fromEntries(rowsOf(await supabase.from("dept_cost_submitted").select("department, lines").eq("org_id", orgId).eq("fiscal_year", fy)).map((r) => [r.department, r.lines.map((l: any) => ({ ...l, amount_inr: Number(l.amount_inr) }))]));

/** The years of the sheets. `next` is the AOP in hand and `current` the year beside it: an AOP that is not approved by 31 March stays
 *  here until the cycle of the one after it is opened, as on every AOP page. `running` is the year we are in; `actual` has last year
 *  too until its books close. A department and its head do not read the cycles, so the server looks for them. */
export async function deptYears(supabase: SupabaseClient, orgId: string, actor: Pick<Actor, "departments">) {
  let reader = supabase;
  if (actor.departments.length && !actor.departments.some(unitOf)) try { reader = createAdminClient(); } catch { /* without the server's key they see next year's */ }
  const plan = await planYear(reader, orgId);
  return { current: plan.basis, next: plan.fy, running: fyFor(0), actual: actualYears(istDate()) };
}
/** These AOPs, and each started month of the years whose actual is open and of the year beside the AOP. */
const sheetKeys = (aops: string[], beside: string) => {
  const open = actualYears(istDate()), years = open.some((a) => a.fy === beside) ? open : [...open, { fy: beside, open: 12 }];
  return [...new Set([...aops, ...years.flatMap((a) => [a.fy, ...Array.from({ length: a.open }, (_, i) => sheetKey(a.fy, i + 1))])])];
};

/** Verticals without a Business Head login: nobody can enter their Sales Team cost yet. */
const loadHeadless = async (supabase: SupabaseClient, orgId: string): Promise<string[]> =>
  rowsOf(await supabase.from("business_units").select("id").eq("org_id", orgId).eq("is_active", true).is("manager_user_id", null)).map((b) => b.id);

/** The department heads who can sign in, for those who submit on a department's behalf. */
const loadHeads = async (supabase: SupabaseClient): Promise<string[]> => rowsOf<any>((await supabase.rpc("fn_dept_heads")) as any);

export async function loadDeptCosts(supabase: SupabaseClient, orgId: string, actor: Pick<Actor, "kind" | "departments">) {
  const years = await deptYears(supabase, orgId, actor), keys = sheetKeys([years.current, years.next], years.current), monthly = seesMonths(actor), yearly = keys.filter((k) => !parseSheet(k).month), head = actor.departments.some(unitOf);
  const [lines, toDate, verticals, sheets, deadlines, estimates, changes, freezes, ledger, last, headless, submitted, heads] = await Promise.all([
    loadLines(supabase, orgId, monthly ? keys : yearly),
    monthly ? [] : loadToDate(supabase, years.current),
    loadVerticals(supabase),
    supabase.from("dept_cost_sheets").select("*").eq("org_id", orgId).in("fiscal_year", keys),
    loadDeadlines(supabase, orgId),
    loadEstimates(supabase, orgId, years.next),
    loadChanges(supabase, orgId, yearly),
    loadFreezes(supabase, orgId),
    monthly ? loadLedger(supabase, orgId, years.actual.map((y) => y.fy)) : undefined,
    head ? supabase.rpc("fn_dept_last_month", { p_fy: years.current }) : null,
    actor.departments.length ? [] : loadHeadless(supabase, orgId),
    loadSubmitted(supabase, orgId, years.next),
    monthly ? loadHeads(supabase) : [],
  ]);
  if (last?.error) throw last.error;
  return { lines: [...lines, ...toDate], estimates, ...changes, freezes, ledger, submitted, verticals, headless, heads, salesLast: Number(last?.data) || 0, years, sheets: rowsOf<Sheet>(sheets as any), dates: { ...deadlines, today: istDate(), emailOn: !!process.env.RESEND_API_KEY && !!process.env.CRON_SECRET } };
}

async function loadDeadlines(supabase: SupabaseClient, orgId: string): Promise<{ deadlines: Deadline[]; monthDays?: MonthDays }> {
  const [a, b] = await Promise.all([
    supabase.from("dept_cost_deadlines").select("fiscal_year, submit_by, head_by, cfo_by").eq("org_id", orgId).in("fiscal_year", [fyFor(0), fyFor(1)]),
    supabase.from("dept_cost_month_days").select("submit_day, head_day, cfo_day, starts_on").eq("org_id", orgId).maybeSingle(),
  ]);
  return { deadlines: (a.data as Deadline[]) ?? [], monthDays: (b.data as MonthDays) ?? undefined };
}

/** How many department costs are past their date, for the dashboard. */
export async function countLate(supabase: SupabaseClient, orgId: string): Promise<number> {
  const { deadlines, monthDays } = await loadDeadlines(supabase, orgId);
  if (!deadlines.length && !monthDays) return 0;
  const { data, error } = await supabase.from("dept_cost_sheets").select("*").eq("org_id", orgId).in("fiscal_year", sheetKeys([fyFor(0), fyFor(1)], fyFor(0)));
  if (error) return 0;
  const sheets = (data as Sheet[]) ?? [], today = istDate(), ids = toSubmit(sheets, sheets.some((s) => unitOf(s.department)) ? await loadVerticals(supabase) : []);
  return [...deadlines.flatMap((d) => aopDue(sheets, d, today, ids)), ...(monthDays ? actualDue(sheets, monthDays, today) : [])].filter((x) => x.daysLeft < 0).length;
}

/** Database messages are written for people; anything else gets a plain fallback. */
export function plainError(e: { code?: string; message: string }): string {
  return dbMessage(e, "The cost could not be saved. Please check the lines and try again.");
}
