/** Server-side reads for department costs. Row security decides what comes back:
 *  a department login receives its own department, a head the ones they approve. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { actualYears, fyFor, sheetKey, type Actor, type Sheet, type StoredLine, type Vertical } from "@/lib/dept-costs/model";
import type { Estimate } from "@/lib/dept-costs/one-sheet";
import { actualDue, aopDue, istDate, type Deadline, type MonthDays } from "@/lib/dept-costs/timeline";

export async function getActor(supabase: SupabaseClient): Promise<(Actor & { orgId: string; person: string }) | null> {
  const { data } = await supabase.rpc("fn_dept_actor");
  const rows = (data as any[]) ?? [];
  const a = rows[0];
  if (!a) return null;
  const departments = rows.map((r) => r.department).filter(Boolean);
  return { kind: a.kind, department: departments.length === 1 ? departments[0] : null, departments, orgId: a.org_id, person: a.person ?? "" };
}

export async function loadVerticals(supabase: SupabaseClient): Promise<Vertical[]> {
  const { data } = await supabase.rpc("fn_dept_verticals");
  return ((data as any[]) ?? []).map((v) => ({ id: v.id, name: v.name }));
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
  return ((rows as any[]) ?? []).map((r) => ({
    department: r.department, fiscal_year: r.fiscal_year, vendor_name: r.vendor_name, expense_head: r.expense_head, amount_inr: Number(r.amount_inr),
    allocation: r.allocation, business_unit_id: r.business_unit_id, remarks: r.remarks, source_key: r.source_key ?? null,
  }));
}

/** What departments typed for the months left of this year, kept with next year's AOP. */
export async function loadEstimates(supabase: SupabaseClient, orgId: string, fy: string): Promise<Estimate[]> {
  const rows = await fetchAll((from, to) =>
    supabase.from("dept_cost_estimates").select("department, line_key, from_month, amount_inr").eq("org_id", orgId).eq("fiscal_year", fy).order("department").order("line_key").range(from, to)
  );
  return ((rows as any[]) ?? []).map((r) => ({ department: r.department, line_key: r.line_key, from_month: Number(r.from_month), amount_inr: Number(r.amount_inr) }));
}

/** The three sheets' years. `actual` has last year too until its books close. */
export const deptYears = () => ({ current: fyFor(0), next: fyFor(1), actual: actualYears(istDate()) });
/** Every sheet on screen: both AOPs and each started month, with the AOP it is compared to. */
const sheetKeys = () => {
  const y = deptYears();
  return [...new Set([y.current, y.next, ...y.actual.flatMap((a) => [a.fy, ...Array.from({ length: a.open }, (_, i) => sheetKey(a.fy, i + 1))])])];
};

export async function loadDeptCosts(supabase: SupabaseClient, orgId: string) {
  const years = deptYears(), keys = sheetKeys();
  const [lines, verticals, { data: sheets }, deadlines, estimates] = await Promise.all([
    loadLines(supabase, orgId, keys),
    loadVerticals(supabase),
    supabase.from("dept_cost_sheets").select("*").eq("org_id", orgId).in("fiscal_year", keys),
    loadDeadlines(supabase, orgId),
    loadEstimates(supabase, orgId, years.next),
  ]);
  return { lines, estimates, verticals, years, sheets: ((sheets as any[]) ?? []) as Sheet[], dates: { ...deadlines, today: istDate(), emailOn: !!process.env.RESEND_API_KEY && !!process.env.CRON_SECRET } };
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
  const { data, error } = await supabase.from("dept_cost_sheets").select("*").eq("org_id", orgId).in("fiscal_year", sheetKeys());
  if (error) return 0;
  const sheets = (data as Sheet[]) ?? [], today = istDate();
  return [...deadlines.flatMap((d) => aopDue(sheets, d, today)), ...(monthDays ? actualDue(sheets, monthDays, today) : [])].filter((x) => x.daysLeft < 0).length;
}

/** Database messages are written for people; anything else gets a plain fallback. */
export function plainError(e: { code?: string; message: string }): string {
  return e.code === "P0001" ? e.message : "The cost could not be saved. Please check the lines and try again.";
}
