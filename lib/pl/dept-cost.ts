/** The AOP of the departments that the CFO has approved, as every P&L, Cost Control and the AOP take it:
 *  direct cost to its vertical, Mid Office and Support to allocation. The actual cost is in month-cost.ts. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadBooks } from "./books";
import { aopRevenue, type DeptCost, type DeptCosts } from "./head-data";
import { loadVerticalShares } from "./shares";
import type { PayGroup } from "./month-cost";
import { byAopRevenue, shareOf, shareOut, splitsFrom, type Purpose } from "@/lib/allocation/model";
import { loadShareRows } from "@/lib/allocation/server";
import { yearBeside } from "@/lib/aop/plan-year";
import { baseDept, parseSheet, sheetKey } from "@/lib/dept-costs/model";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { rowsOf } from "@/lib/supabase/rows";

type Approved = { fiscal_year: string; allocation: string; business_unit_id: string | null; amount: number };
const loadApproved = (supabase: SupabaseClient) =>
  fetchAll<Approved>((a, b) => supabase.rpc("fn_dept_cost_approved").order("fiscal_year").order("allocation").order("business_unit_id").range(a, b));
/** The same for the server's own client, which is nobody to that function: every vertical's direct cost of these years. */
async function readApproved(supabase: SupabaseClient, orgId: string, years: string[]): Promise<Approved[]> {
  const [sheets, lines] = await Promise.all([
    supabase.from("dept_cost_sheets").select("department, fiscal_year").eq("org_id", orgId).eq("status", "approved").in("fiscal_year", years),
    fetchAll<any>((a, b) => supabase.from("dept_cost_lines").select("department, fiscal_year, allocation, business_unit_id, amount_inr").eq("org_id", orgId).in("fiscal_year", years).order("id").range(a, b)),
  ]);
  const ready = new Set(rowsOf<{ department: string; fiscal_year: string }>(sheets as any).map((s) => `${s.department}|${s.fiscal_year}`));
  return lines.filter((l) => ready.has(`${l.department}|${l.fiscal_year}`)).map((l) => ({ ...l, amount: Number(l.amount_inr) || 0 }));
}

/** The first active fixed percentage rule of a book, as a fraction for each vertical. A rule kept for one
 *  ledger account is not for department cost, which has no ledger account; it shares that account in the
 *  expense listings. Without such a rule, common cost is shared like the rest of Support. */
export async function fixedRule(supabase: SupabaseClient, orgId: string, purpose: Purpose): Promise<Record<string, number> | undefined> {
  const rules = rowsOf(await supabase
    .from("allocation_rules")
    .select("id, method, source_account")
    .eq("org_id", orgId)
    .eq("purpose", purpose)
    .eq("is_active", true)
    .eq("source_type", "expense")
    .neq("method", "driver")
    .order("priority").order("created_at"));
  const rule = rules.find((r) => !r.source_account);
  if (!rule || (rule.method !== "percent" && rule.method !== "direct")) return undefined;
  const t = rowsOf(await supabase.from("allocation_rule_targets").select("business_unit_id, weight").eq("rule_id", rule.id)).sort((x, y) => Number(y.weight) - Number(x.weight));
  const to = rule.method === "direct" ? t.slice(0, 1) : t, total = to.reduce((s, x) => s + Number(x.weight), 0);
  return total > 0 ? Object.fromEntries(to.map((x) => [x.business_unit_id, Number(x.weight) / total])) : undefined;
}

/** The fixed percentage rule of each book, where there is one. */
export const fixedRules = async (supabase: SupabaseClient, orgId: string): Promise<Partial<Record<Purpose, Record<string, number>>>> => {
  const [mis, aop] = await Promise.all([fixedRule(supabase, orgId, "mis"), fixedRule(supabase, orgId, "aop")]);
  return { mis, aop };
};

function sum(mine: Approved[], commonSplit?: Record<string, number>): DeptCost | undefined {
  if (!mine.length) return undefined;
  const d: DeptCost = { direct: 0, directByBu: {}, mid: 0, common: 0, commonSplit };
  for (const r of mine) {
    const amount = Number(r.amount) || 0;
    if (r.allocation === "common") d.common += amount;
    else if (r.allocation === "mid") d.mid += amount;
    else {
      d.direct += amount;
      if (r.business_unit_id) d.directByBu[r.business_unit_id] = (d.directByBu[r.business_unit_id] ?? 0) + amount;
    }
  }
  return d;
}
const of = (rows: Approved[], fy: string) => rows.filter((r) => r.fiscal_year === fy);

/** The AOP of a year, and the AOP in hand. `server`: read with the server's own client, for the whole company. */
export async function loadDeptCost(supabase: SupabaseClient, orgId: string, year: string, planFy: string, server = false, rules: ReturnType<typeof fixedRules> = fixedRules(supabase, orgId)): Promise<DeptCosts | undefined> {
  const [rows, { mis, aop }] = await Promise.all([server ? readApproved(supabase, orgId, [year, planFy]) : loadApproved(supabase), rules]);
  return rows.length ? { aop: sum(of(rows, year), mis), next: sum(of(rows, planFy), aop), rule: mis } : undefined;
}

/** Payroll of the present team in an AOP still being planned, for the year, as Finance entered it. */
export type TeamPay = { group: PayGroup; unit: string | null; fixed: number; variable: number };
const GROUP_OF: Record<string, PayGroup> = { vertical: "direct", mid: "mid", common: "support", mgmt: "mgmt" };
/** A Business Head or Managing Director receives their own verticals, without what is shared. `server`: every row of
 *  this organisation, for the server's own client. */
export async function loadTeam(supabase: SupabaseClient, fy: string, server?: string): Promise<TeamPay[]> {
  const rows = await fetchAll<any>((a, b) => server
    ? supabase.from("payroll_lines").select("allocation, business_unit_id, fixed:fixed_inr, variable:variable_inr").eq("org_id", server).eq("period", fy).order("allocation").order("business_unit_id").range(a, b)
    : supabase.rpc("fn_payroll_plan", { p_fy: fy }).order("allocation").order("business_unit_id").range(a, b));
  return rows.map((r) => ({ group: GROUP_OF[r.allocation], unit: r.business_unit_id, fixed: Number(r.fixed) || 0, variable: Number(r.variable) || 0 }));
}

/** One expense head of a department on its approved sheets, the Sales Team's of all verticals together. `to`: where it goes, a vertical's id, "mid" or "common". */
export type DeptHead = { department: string; head: string; to: string[]; aop: number; next: number; /** By month, April first. */ actual: number[] };

/** The sheets by department and expense head, for Cost Control, and the months in which the actual of a department
 *  with an AOP is missing. Row security decides: a reader who may not see the lines gets none. */
export async function loadDeptHeads(supabase: SupabaseClient, orgId: string, year: string, planFy: string): Promise<{ heads: DeptHead[]; incomplete: number[] }> {
  const months = Array.from({ length: 12 }, (_, i) => sheetKey(year, i + 1)), keys = [...new Set([year, planFy, ...months])];
  const [sheets, lines] = await Promise.all([
    supabase.from("dept_cost_sheets").select("department, fiscal_year").eq("org_id", orgId).eq("status", "approved").in("fiscal_year", keys),
    fetchAll<any>((a, b) => supabase.from("dept_cost_lines").select("department, fiscal_year, expense_head, allocation, business_unit_id, amount_inr").eq("org_id", orgId).in("fiscal_year", keys).order("id").range(a, b)),
  ]);
  const approved = rowsOf<{ department: string; fiscal_year: string }>(sheets as any), ready = new Set(approved.map((s) => `${s.department}|${s.fiscal_year}`)), heads = new Map<string, DeptHead>();
  for (const l of lines) {
    if (!ready.has(`${l.department}|${l.fiscal_year}`)) continue;
    const department = baseDept(l.department), head = String(l.expense_head ?? "").trim().replace(/\s+/g, " "), key = `${department}|${head.toLowerCase()}`, { fy, month } = parseSheet(l.fiscal_year), amount = Number(l.amount_inr) || 0;
    const h = heads.get(key) ?? { department, head, to: [], aop: 0, next: 0, actual: Array(12).fill(0) }, to = l.allocation === "vertical" ? l.business_unit_id ?? "" : l.allocation;
    if (!h.to.includes(to)) h.to.push(to);
    if (month) h.actual[month - 1] += amount;
    else { if (fy === year) h.aop += amount; if (fy === planFy) h.next += amount; }
    heads.set(key, h);
  }
  // The verticals' Sales Team AOP is on their own sheets, its actual on the department's.
  const having = (k: string) => new Set<string>(lines.filter((l) => l.fiscal_year === k && ready.has(`${l.department}|${k}`)).map((l) => baseDept(l.department))), all = [...having(year)];
  const incomplete = months.flatMap((k, i) => { const done = having(k); return done.size && all.some((d) => !done.has(d)) ? [i] : []; });
  return { heads: [...heads.values()], incomplete };
}

/** An amount of Mid Office or Support cost in a vertical's AOP. `pay`: it is payroll, and of which group. */
export type SharedPart = { unit: string; bucket: "mid" | "support"; pay?: PayGroup; fixed: number; variable: number; amount: number };
/** Each active vertical's part of the Mid Office and Support cost in next year's AOP: of the department sheets, and of
 *  the payroll Finance entered. For a reader of the whole company only: a Business Head knows no other share than their own. */
export async function loadSharedCost(supabase: SupabaseClient, orgId: string, fy: string, entered: Promise<TeamPay[]> = loadTeam(supabase, fy)): Promise<SharedPart[]> {
  const [approved, team] = await Promise.all([loadApproved(supabase), entered]), d = sum(of(approved, fy).filter((r) => r.allocation !== "vertical")), pay = team.filter((t) => t.group !== "direct");
  if (!d && !pay.length) return [];
  const [rule, revenue, rows, units] = await Promise.all([
    fixedRule(supabase, orgId, "aop"), loadVerticalShares(supabase),
    loadShareRows(supabase, orgId).then(async (r) => (r.some((x) => x.aop && x.is_active && x.purpose === "aop") ? byAopRevenue(r, aopRevenue({ books: await loadBooks(supabase, orgId, undefined, yearBeside(fy, -1)) })) : r)),
    supabase.from("business_units").select("id").eq("org_id", orgId).eq("is_active", true).order("code"),
  ]);
  const drivers = splitsFrom(rows).aop, ids = rowsOf<{ id: string }>(units as any).map((u) => u.id);
  const weight = (bucket: "mid" | "support", part: "pay" | "other") => ids.map((id) => shareOf(id, revenue[id] ?? 0, bucket === "support" ? rule : undefined, drivers?.[bucket]?.[part]));
  const parts = (bucket: "mid" | "support", fixed: number, variable: number, other: number, group?: PayGroup) => {
    const by = weight(bucket, group ? "pay" : "other"), [f, v, o] = [fixed, variable, other].map((x) => shareOut(x, by));
    return ids.map((unit, i): SharedPart => ({ unit, bucket, pay: group, fixed: f[i], variable: v[i], amount: f[i] + v[i] + o[i] }));
  };
  return [...(d ? [...parts("mid", 0, 0, d.mid), ...parts("support", 0, 0, d.common)] : []), ...pay.flatMap((t) => parts(t.group === "mid" ? "mid" : "support", t.fixed, t.variable, 0, t.group))].filter((p) => p.amount);
}
