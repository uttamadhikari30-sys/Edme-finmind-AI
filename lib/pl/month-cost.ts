/**
 * The non payroll cost of a month as the department sheets charge it to each vertical: its own, and its
 * part of Mid Office and Support. The database shares it by the Allocation Rules (029), so that a Business
 * Head receives their own vertical and nothing of another.
 *
 * In a month that Finance has frozen it takes the place of the ledger's non payroll accounts in every P&L.
 * Until then the P&L stays with the ledger, and only Finance, the CFO and the Owner receive the month here,
 * for Cost Control.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { isOf, type Only } from "@/lib/supabase/rows";
import { monthsLabel, sheetKey } from "@/lib/dept-costs/model";
import { monthIndex, yearOf } from "@/lib/month-list";
import { kindOf } from "./kinds";

export type Split = Record<"direct" | "mid" | "support", number>;
export type SheetCost = Split & { frozen: boolean };
/** key: the month as the department sheets name it. unit null: what revenue without a vertical leaves with nobody. */
export type MonthCost = SheetCost & { key: string; unit: string | null };
type Period = { id: string; start_date: string };
type Account = { account_name: string; account_type: string };

/** `server`: the frozen months of every vertical of this organisation, for the server's own client. */
export async function loadMonthCost(supabase: SupabaseClient, { only, server }: { only?: Only; server?: string } = {}): Promise<MonthCost[]> {
  const rows = await fetchAll<any>((a, b) => (server ? supabase.rpc("fn_dept_frozen_cost", { p_org: server }) : supabase.rpc("fn_dept_month_cost")).order("fiscal_year").order("business_unit_id").range(a, b));
  return rows
    .map((r) => ({ key: r.fiscal_year, unit: r.business_unit_id, direct: Number(r.direct), mid: Number(r.mid), support: Number(r.support), frozen: r.frozen }))
    .filter((r) => isOf(only, r.unit));
}

const keyOf = (p: Period) => sheetKey(yearOf(p.start_date), monthIndex(p.start_date) + 1);
/** The months of the list that are frozen. */
export function frozenIn<P extends Period>(periods: P[], cost: MonthCost[]): P[] {
  const keys = new Set(cost.filter((c) => c.frozen).map((c) => c.key));
  return periods.filter((p) => keys.has(keyOf(p)));
}
export const costIn = (p: Period, cost: MonthCost[]) => { const key = keyOf(p); return cost.filter((c) => c.key === key); };

/** What a P&L calls the cost of the department sheets. */
export const ADMIN_COST = "Administrative Cost";
/** An account that gives way to the department sheets. */
export const isAdmin = (c: Account) => kindOf(c.account_name, c.account_type) === "other";
/** An account as a P&L lists it. The sheets have no ledger accounts, so once a month of the year is frozen its
 *  non payroll accounts are one line, in the actual and in the AOP. */
export const accountName = (c: Account, grouped: boolean) => (grouped && isAdmin(c) ? ADMIN_COST : c.account_name);

/** Which months have the cost that Finance has frozen, in words; April is 0, `done` the number of months to
 *  date. Empty while there are none. */
export function frozenNote(b?: { fy: string; frozen: number[]; done: number }): string {
  if (!b?.frozen.length) return "";
  const label = (list: number[]) => monthsLabel(b.fy, list.map((m) => m + 1)), open = Array.from({ length: b.done }, (_, m) => m).filter((m) => !b.frozen.includes(m));
  return `Non payroll cost of ${label(b.frozen)} is as frozen by Finance: the direct cost of each vertical and its part of Mid Office and Support.${open.length ? ` For ${label(open)} it is as posted in the ledger, until Finance freezes it.` : ""}`;
}

/** The ledger lines of these months as the P&L counts them. */
export function withFrozen(lines: any[], periods: Period[], cost: MonthCost[]): any[] {
  const frozen = frozenIn(periods, cost), ids = new Set(frozen.map((p) => p.id));
  if (!ids.size) return lines;
  const sheets = frozen.flatMap((p) => costIn(p, cost).filter((c) => c.direct || c.mid || c.support).map((c) => ({
    debit_amount: c.direct + c.mid + c.support, credit_amount: 0, business_unit_id: c.unit,
    chart_of_accounts: { account_code: "", account_name: ADMIN_COST, account_type: "expense" }, journal_entries: { period_id: p.id, created_by: "finance" },
  })));
  return [...lines.filter((l) => !ids.has(l.journal_entries.period_id) || !isAdmin(l.chart_of_accounts)), ...sheets];
}
