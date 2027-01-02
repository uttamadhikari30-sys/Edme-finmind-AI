/** Payroll by vertical for its page and its Excel file. Row security gives the sheets to Finance, the CFO and the Owner only. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fixedRule } from "@/lib/pl/dept-cost";
import { loadBooks } from "@/lib/pl/books";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { ALL_MONTHS, getHeadValues, payIn, scopedValues, type CostOverride, type Dataset } from "@/lib/pl/head-data";
import { shareOf } from "@/lib/allocation/model";
import { yearBeside } from "@/lib/aop/plan-year";
import { actualYears, fyFor, sheetKey } from "@/lib/dept-costs/model";
import { loadLedger } from "@/lib/dept-costs/server";
import { istDate } from "@/lib/dept-costs/timeline";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { rowsOf } from "@/lib/supabase/rows";
import { addPay, ctc, PAYROLL_EDITORS, restKey, SHARED_GROUPS, type Entry, type Lines, type Pay, type PayrollYear, type Row } from "./model";

const paise = (v: number) => Math.round(v * 100) / 100;

/** The person's company and role when they may open payroll, null for everyone else. */
export async function payrollMember(supabase: SupabaseClient, userId: string): Promise<{ orgId: string; role: string } | null> {
  const { data, error } = await supabase.from("org_members").select("org_id, role").eq("user_id", userId).limit(1).maybeSingle(), role = String((data as any)?.role ?? "").toLowerCase();
  if (error) throw error;
  return PAYROLL_EDITORS.includes(role) ? { orgId: (data as any).org_id, role } : null;
}
/** The years whose actual can be entered, this year first: last year too until June. `first` ("2025") puts that year in front. */
export const payrollYears = (first?: string | null) => actualYears(istDate()).map((y) => y.fy).sort((a, b) => Number(b.slice(3, 7) === first) - Number(a.slice(3, 7) === first) || b.localeCompare(a));

/** `fy`: the year whose payroll is shown; the AOP beside it is of the year after. */
export async function loadPayroll(supabase: SupabaseClient, orgId: string, fy = fyFor(0)): Promise<PayrollYear> {
  const next = yearBeside(fy, 1), ended = actualYears(istDate()).find((y) => y.fy === fy)?.over ?? 0;
  const months = Array.from({ length: ended }, (_, i) => sheetKey(fy, i + 1)), keys = [fy, next, restKey(fy), ...months];
  const [config, books, units, sheets, lines, shutQ, budget, ledger, rule, nextRule] = await Promise.all([
    loadCostConfig(supabase, orgId),
    fy === fyFor(0) ? null : loadBooks(supabase, orgId, undefined, fy),
    supabase.from("business_units").select("id, code, name, is_active").eq("org_id", orgId).order("code"),
    supabase.from("payroll_sheets").select("period, version, updated_name, updated_at, frozen_name, frozen_at").eq("org_id", orgId).in("period", keys),
    fetchAll<any>((a, b) => supabase.from("payroll_lines").select("period, allocation, business_unit_id, fixed_inr, variable_inr").eq("org_id", orgId).in("period", keys).order("period").order("allocation").order("business_unit_id").range(a, b)),
    supabase.rpc("fn_payroll_shut", { p_periods: keys }),
    supabase.from("budgets").select("source").eq("org_id", orgId).eq("fiscal_year", fy).order("created_at", { ascending: false }).limit(1),
    loadLedger(supabase, orgId, [fy], "pay"),
    fixedRule(supabase, orgId, "mis"), fixedRule(supabase, orgId, "aop"),
  ]);
  const cost: CostOverride = { ...config, books: books ?? config.books, ahead: undefined }, all = rowsOf<{ id: string; code: string | null; name: string; is_active: boolean }>(units);

  const entries: Record<string, Entry> = Object.fromEntries(rowsOf(sheets).map((s) => [s.period, { version: s.version, lines: {}, by: s.updated_name, at: s.updated_at, frozen: s.frozen_at ? { by: s.frozen_name, at: s.frozen_at } : null }]));
  for (const l of lines) if (entries[l.period]) entries[l.period].lines[l.business_unit_id ?? l.allocation] = { fixed: Number(l.fixed_inr), variable: Number(l.variable_inr) };

  // Front Office payroll posted without a vertical stands with Support, so that the rows add up to MIS.
  const fromMis = (dataset: Dataset, m: number[]): Lines => {
    const whole = payIn(getHeadValues(dataset, m, cost)), own = all.map((u) => [u.id, payIn(scopedValues(dataset, m, cost, [u.id])).direct] as const), direct = addPay(own.map(([, p]) => p));
    const shared = { mid: whole.mid, common: addPay([whole.support, whole.direct, { fixed: -direct.fixed, variable: -direct.variable }]), mgmt: whole.mgmt };
    return Object.fromEntries([...own, ...Object.entries(shared)].map(([id, p]) => [id, { fixed: Math.max(0, paise(p.fixed)), variable: Math.max(0, paise(p.variable)) }]));
  };
  const mis = { [fy]: fromMis("mis_aop", ALL_MONTHS), ...Object.fromEntries(months.map((k, m) => [k, fromMis("mis_actual", [m])])) };

  const has = (k: string, id?: string) => Object.entries((entries[k] ?? { lines: mis[k] ?? {} }).lines).some(([i, p]) => (!id || i === id) && ctc(p) > 0);
  const rows: Row[] = [
    ...all.filter((u) => u.is_active || keys.some((k) => has(k, u.id))).map((u) => ({ id: u.id, code: u.code ?? "", name: u.name, group: "vertical" as const })),
    ...SHARED_GROUPS.map((g) => ({ id: g.id as string, code: "", name: g.name as string, group: g.id })),
  ];
  const revenue = (dataset: Dataset) => Object.fromEntries(["", ...all.map((u) => u.id)].map((id) => { const v = id ? scopedValues(dataset, ALL_MONTHS, cost, [id]) : getHeadValues(dataset, ALL_MONTHS, cost); return [id, v.NEW + v.RENEWAL + v.CONSULT]; }));
  const of = new Map(cost.books!.units.map((u) => [u.id, u])), split = (s: NonNullable<CostOverride["splits"]>["mis"], fixed?: Record<string, number>) =>
    Object.fromEntries(all.map((u) => { const r = of.get(u.id)?.share ?? 0; return [u.id, { mid: shareOf(u.id, r, s?.mid?.pay), support: shareOf(u.id, r, fixed, s?.support?.pay) }]; }));
  return {
    fy, next, ended, last: months.reduce((t, k, i) => (has(k) ? i + 1 : t), 0), rows, entries, mis,
    approved: rowsOf<{ source: string | null }>(budget)[0]?.source === "aop",
    shut: Object.fromEntries(rowsOf<{ period: string; why: string | null }>(shutQ).map((r) => [r.period, r.why])),
    closed: months.flatMap((k, i) => (ledger.closed.includes(k) ? [i + 1] : [])), ledger: ledger.cost[fy],
    joiners: Object.fromEntries(all.map((u) => [u.id, (of.get(u.id)?.next?.joiners ?? []).reduce((t, v) => t + v, 0)])),
    revenue: { aop: revenue("mis_aop"), year: revenue("mis_le"), next: revenue("aop_plan") },
    shares: { now: split(cost.splits?.mis, rule), next: split(cost.splits?.aop, nextRule) },
  };
}

/** The payroll of a year's months that is entered and not frozen yet, April first: it is not in the P&L. Only who may open Payroll
 *  Cost receives it. */
export async function loadOpenPay(supabase: SupabaseClient, orgId: string, fy: string): Promise<(Lines | undefined)[]> {
  const keys = ALL_MONTHS.map((m) => sheetKey(fy, m + 1)), sheets = rowsOf<{ period: string; frozen_at: string | null }>(await supabase.from("payroll_sheets").select("period, frozen_at").eq("org_id", orgId).in("period", keys)), open = sheets.filter((s) => !s.frozen_at).map((s) => s.period);
  const lines = open.length ? await fetchAll<any>((a, b) => supabase.from("payroll_lines").select("period, allocation, business_unit_id, fixed_inr, variable_inr").eq("org_id", orgId).in("period", open).order("period").order("allocation").order("business_unit_id").range(a, b)) : [];
  return keys.map((k) => (open.includes(k) ? Object.fromEntries(lines.filter((l) => l.period === k).map((l) => [l.business_unit_id ?? l.allocation, { fixed: Number(l.fixed_inr), variable: Number(l.variable_inr) }])) : undefined));
}

/** Messages of the database are written for people; anything else gets a plain one. */
export const payrollError = (e: { code?: string; message: string }) => (e.code === "P0001" || (e.code === "42501" && e.message.startsWith("Only ")) ? e.message : "The payroll could not be saved. Please check the amounts and try again.");
