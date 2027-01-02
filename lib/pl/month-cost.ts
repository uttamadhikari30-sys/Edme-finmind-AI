/**
 * The cost of a month as Finance has entered it for each vertical: its own, and its part of Mid Office and
 * Support. Non payroll cost is on the department sheets, payroll on Payroll Cost. The database shares both by
 * the Allocation Rules (029, 034), so that a Business Head receives their own vertical and nothing of another.
 *
 * In a month that Finance has frozen it takes the place of the ledger's accounts of that kind in every P&L.
 * Until then the P&L stays with the ledger. Only Finance, the CFO and the Owner receive a month of the
 * department sheets here before that, for Cost Control.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { isOf, type Only } from "@/lib/supabase/rows";
import { monthsLabel, sheetKey } from "@/lib/dept-costs/model";
import { monthIndex, yearOf } from "@/lib/month-list";
import { FEES, kindOf, type Pay } from "./kinds";

export type Split = Record<"direct" | "mid" | "support", number>;
export type SheetCost = Split & { frozen: boolean };
/** Payroll by where it stands in the P&L. In a Split, Management is part of Support. */
export type PayGroup = "direct" | "mid" | "support" | "mgmt";
export const PAY_GROUPS: PayGroup[] = ["direct", "mid", "support", "mgmt"];
export type PayCost = Record<PayGroup, Pay>;
/** key: the month as the department sheets name it. unit null: what revenue without a vertical leaves with nobody.
 *  pay: the row is payroll. With a year alone as its key it is what the payroll AOP of that year in MIS is made of. */
export type MonthCost = SheetCost & { key: string; unit: string | null; pay?: PayCost };
type Period = { id: string; start_date: string };
type Account = { account_name: string; account_type: string };

/** `server`: the frozen months of every vertical of this organisation, for the server's own client. */
export async function loadMonthCost(supabase: SupabaseClient, { only, server }: { only?: Only; server?: string } = {}): Promise<MonthCost[]> {
  const [sheets, payroll] = await Promise.all([
    fetchAll<any>((a, b) => (server ? supabase.rpc("fn_dept_frozen_cost", { p_org: server }) : supabase.rpc("fn_dept_month_cost")).order("fiscal_year").order("business_unit_id").range(a, b)),
    fetchAll<any>((a, b) => (server ? supabase.rpc("fn_payroll_cost_of", { p_org: server }) : supabase.rpc("fn_payroll_cost")).order("period").order("business_unit_id").range(a, b)),
  ]);
  return [
    ...sheets.map((r): MonthCost => ({ key: r.fiscal_year, unit: r.business_unit_id, direct: Number(r.direct), mid: Number(r.mid), support: Number(r.support), frozen: r.frozen })),
    ...payroll.map((r): MonthCost => {
      const pay = Object.fromEntries(PAY_GROUPS.map((g) => [g, { fixed: Number(r[`${g}_fixed`]), variable: Number(r[`${g}_variable`]) }])) as PayCost, ctc = (g: PayGroup) => pay[g].fixed + pay[g].variable;
      return { key: r.period, unit: r.business_unit_id, direct: ctc("direct"), mid: ctc("mid"), support: ctc("support") + ctc("mgmt"), frozen: true, pay };
    }),
  ].filter((r) => isOf(only, r.unit));
}

const keyOf = (p: Period) => sheetKey(yearOf(p.start_date), monthIndex(p.start_date) + 1);
/** The months of the list whose cost is frozen: that of the department sheets, or with `pay` the payroll. */
export function frozenIn<P extends Period>(periods: P[], cost: MonthCost[], pay = false): P[] {
  const keys = new Set(cost.filter((c) => c.frozen && !!c.pay === pay).map((c) => c.key));
  return periods.filter((p) => keys.has(keyOf(p)));
}
export const costIn = (p: Period, cost: MonthCost[], pay = false) => { const key = keyOf(p); return cost.filter((c) => c.key === key && !!c.pay === pay); };

/** What a P&L calls the cost of the department sheets, and that of Payroll Cost. */
export const ADMIN_COST = "Administrative Cost", PAYROLL_COST = "Payroll Cost";
/** An account that gives way to the department sheets, and one that gives way to Payroll Cost. */
export const isAdmin = (c: Account) => kindOf(c.account_name, c.account_type) === "other";
export const isPay = (c: Account) => kindOf(c.account_name, c.account_type) === "pay";
/** The two kinds of cost that Finance freezes by month. */
export const FROZEN_KINDS = [{ name: ADMIN_COST, is: isAdmin, pay: false }, { name: PAYROLL_COST, is: isPay, pay: true }];
/** Which kinds have a frozen month in the year. The entered cost has no ledger accounts, so from then on the
 *  accounts of that kind are one line, in the actual and in the AOP. */
export type Grouped = { admin: boolean; pay: boolean };
export const groupedIn = (year: Period[], cost: MonthCost[]): Grouped => ({ admin: frozenIn(year, cost).length > 0, pay: frozenIn(year, cost, true).length > 0 });
/** An account as a P&L lists it. */
export const accountName = (c: Account, grouped: Grouped) => (grouped.admin && isAdmin(c) ? ADMIN_COST : grouped.pay && isPay(c) ? PAYROLL_COST : kindOf(c.account_name, c.account_type) === "fees" ? FEES : c.account_name);

/** Which months have the cost that Finance has frozen, in words; April is 0, `done` the number of months to
 *  date. Empty while there are none. */
export function frozenNote(b?: { fy: string; frozen: number[]; payroll?: number[]; done: number }): string {
  const label = (list: number[]) => monthsLabel(b!.fy, list.map((m) => m + 1));
  const say = (what: string, months: number[] = []) => {
    const open = Array.from({ length: b?.done ?? 0 }, (_, m) => m).filter((m) => !months.includes(m));
    return !months.length ? [] : [`${what} of ${label(months)} is as frozen by Finance: the direct cost of each vertical and its part of Mid Office and Support.${open.length ? ` For ${label(open)} it is as posted in the ledger, until Finance freezes it.` : ""}`];
  };
  return (b?.frozen.length && `${b.frozen}` === `${b.payroll}` ? say("Payroll and non payroll cost", b.frozen) : [...say("Non payroll cost", b?.frozen), ...say("Payroll cost", b?.payroll)]).join(" ");
}

/** The ledger lines of these months as the P&L counts them. */
export function withFrozen(lines: any[], periods: Period[], cost: MonthCost[]): any[] {
  for (const { name, is, pay } of FROZEN_KINDS) {
    const frozen = frozenIn(periods, cost, pay), ids = new Set(frozen.map((p) => p.id));
    if (!ids.size) continue;
    const entered = frozen.flatMap((p) => costIn(p, cost, pay).filter((c) => c.direct || c.mid || c.support).map((c) => ({
      debit_amount: c.direct + c.mid + c.support, credit_amount: 0, business_unit_id: c.unit,
      chart_of_accounts: { account_code: "", account_name: name, account_type: "expense" }, journal_entries: { period_id: p.id, created_by: "finance" },
    })));
    lines = [...lines.filter((l) => !ids.has(l.journal_entries.period_id) || !is(l.chart_of_accounts)), ...entered];
  }
  return lines;
}
