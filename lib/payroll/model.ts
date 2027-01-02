/** Payroll by vertical: names, periods and arithmetic, the same on screen and in Excel. No I/O here.
 *  Who may enter what, and when, is decided in the database (034). */
import { monthLabel, sheetKey } from "@/lib/dept-costs/model";
import { shareOut } from "@/lib/allocation/model";
import type { Pay } from "@/lib/pl/kinds";

export const PAYROLL_EDITORS = ["owner", "cfo", "finance"];
/** A vertical's own payroll, or one of the groups that the Allocation Rules share. */
export type Group = "vertical" | "mid" | "common" | "mgmt";
export const SHARED_GROUPS = [{ id: "mid", name: "Common Cost: Mid Office" }, { id: "common", name: "Common Cost: Support" }, { id: "mgmt", name: "Common Cost: Management" }] as const;
export type { Pay };
export type Part = keyof Pay;
export const PARTS: { id: Part; label: string }[] = [{ id: "fixed", label: "Fixed Pay" }, { id: "variable", label: "Variable Pay" }];
export const NONE: Pay = { fixed: 0, variable: 0 };
/** Fixed pay and variable pay together are the total CTC. */
export const ctc = (p: Pay) => p.fixed + p.variable;
export const addPay = (list: Pay[]): Pay => list.reduce((t, p) => ({ fixed: t.fixed + p.fixed, variable: t.variable + p.variable }), NONE);

/** `id` is the vertical's, or the group's name. */
export type Row = { id: string; code: string; name: string; group: Group };
/** By row. */
export type Lines = Record<string, Pay>;
export type Entry = { version: number; lines: Lines; by: string | null; at: string; frozen: { by: string | null; at: string } | null };
export type PayrollYear = {
  fy: string; next: string;
  /** Months of the year that have ended, and the last of them with a payroll recorded. April = 1. */ ended: number; last: number;
  rows: Row[];
  /** What was entered here, by period: "FY 2026-27" is the AOP, "FY 2026-27 M08" November, "FY 2026-27 EST" the months left. */ entries: Record<string, Entry>;
  /** What MIS holds where nothing was entered: the ledger and the AOP, split by the Expense Heads of the Rule Engine. */ mis: Record<string, Lines>;
  /** This year's AOP was approved in this system: MIS has the last word on it. */ approved: boolean;
  /** Why a period takes no change now; null when it can be entered. */ shut: Record<string, string | null>;
  /** Months signed off in Month Close. */ closed: number[];
  /** Payroll in the ledger by month, April first. */ ledger: number[];
  /** Cost of next year's new joiners, by vertical. Entered in AOP Builder. */ joiners: Record<string, number>;
  /** Revenue by vertical, and of the company under "": the AOP, the Latest Estimate and next year's AOP. */ revenue: Record<"aop" | "year" | "next", Record<string, number>>;
  /** Each vertical's part of what is shared, of Mid Office and of Support and Management: this year, and in next year's AOP. */ shares: Record<"now" | "next", Record<string, { mid: number; support: number }>>;
};

/** What a person has typed and not saved yet. */
export type Typed = Record<string, Record<string, Partial<Pay>>>;
export type Column = "aop" | "ytd" | "rest" | "total" | "next";
export const restKey = (fy: string) => `${fy} EST`;
export const monthKeys = (d: Pick<PayrollYear, "fy" | "ended">, upTo = d.ended) => Array.from({ length: upTo }, (_, i) => sheetKey(d.fy, i + 1));

/** Every figure of the page, with what is typed in its place. */
export function figures(d: PayrollYear, typed: Typed = {}) {
  const entered = (period: string) => !!d.entries[period] && !(d.approved && period === d.fy);
  const months = monthKeys(d, d.last), left = 12 - d.last, rest = restKey(d.fy);
  /** As saved, or as MIS has it. */
  const saved = (period: string, id: string): Pay => (entered(period) ? d.entries[period].lines[id] : d.mis[period]?.[id]) ?? NONE;
  const pay = (period: string, id: string): Pay => ({ ...(period === rest && !entered(rest) ? pace(id) : saved(period, id)), ...typed[period]?.[id] });
  const ytd = (id: string) => addPay(months.map((m) => pay(m, id)));
  /** The months left at the average of the months to date, as the department sheets estimate them; from the AOP while there is no actual. */
  function pace(id: string): Pay {
    const a = pay(d.fy, id), y = ytd(id), at = (p: Part) => Math.round(d.last ? (y[p] / d.last) * left : a[p]);
    return left ? { fixed: at("fixed"), variable: at("variable") } : NONE;
  }
  const of: Record<Column, (id: string) => Pay> = {
    aop: (id) => pay(d.fy, id), ytd, rest: (id) => (left ? pay(rest, id) : NONE), total: (id) => addPay([ytd(id), of.rest(id)]), next: (id) => pay(d.next, id),
  };
  const sum = (c: Column) => addPay(d.rows.map((r) => of[c](r.id)));
  /** Next year's AOP is empty until somebody enters it. */
  const planned = entered(d.next) || Object.keys(typed[d.next] ?? {}).length > 0;
  return { entered, saved, pay, of, sum, planned, month: (m: number, id: string) => pay(sheetKey(d.fy, m), id) };
}
export type Figures = ReturnType<typeof figures>;

/** A period as it is saved: every row as the page shows it. */
export const linesOf = (d: PayrollYear, f: Figures, period: string) => d.rows.map((r) => ({ allocation: r.group, unit: r.group === "vertical" ? r.id : null, ...f.pay(period, r.id) }));
/** The periods to save: those that differ from what is saved, and months entered for the first time, even as the ledger has them. */
export function changed(d: PayrollYear, typed: Typed): string[] {
  const now = figures(d, typed), was = figures(d);
  return Object.keys(typed).filter((p) => !d.shut[p] && Object.entries(typed[p]).some(([id, v]) => (Object.keys(v) as Part[]).some((k) => (!d.entries[p] && / M\d\d$/.test(p)) || Math.abs(now.pay(p, id)[k] - was.pay(p, id)[k]) >= 0.005)));
}
/** Ended months that only the ledger has so far. */
export const fromLedger = (d: PayrollYear) => monthKeys(d).filter((k, i) => !d.entries[k] && !d.shut[k] && d.ledger[i] > 0);
/** These periods exactly as the page shows them. */
export const asShown = (d: PayrollYear, t: Typed, periods: string[]): Typed => { const f = figures(d, t); return { ...t, ...Object.fromEntries(periods.map((p) => [p, Object.fromEntries(d.rows.map((r) => [r.id, f.pay(p, r.id)]))])) }; };
/** These periods of what is typed. */
export const only = (t: Typed, periods: string[]): Typed => Object.fromEntries(periods.map((p) => [p, t[p]]));
export const put = (t: Typed, period: string, id: string, part: Part, v: number): Typed => ({ ...t, [period]: { ...t[period], [id]: { ...t[period]?.[id], [part]: v } } });

/** An amount for the year to date, put into its months that can still change: in proportion to what they show, or in equal parts.
 *  `least` is what the months hold that cannot change, when the amount is below it. */
export function putToDate(d: PayrollYear, t: Typed, id: string, part: Part, v: number): { typed: Typed } | { least: number } {
  const was = figures(d), keys = monthKeys(d, d.last), open = keys.filter((k) => !d.shut[k]), held = keys.filter((k) => d.shut[k]).reduce((s, k) => s + was.saved(k, id)[part], 0);
  if (!open.length || v < held - 0.005) return { least: held };
  return { typed: shareOut(Math.max(0, v - held), open.map((k) => was.saved(k, id)[part])).reduce((x, a, i) => put(x, open[i], id, part, a), t) };
}

/** What a vertical's P&L carries: its own payroll and its part of what is shared. A shared group is its own. */
export function makeUp(d: PayrollYear, f: Figures, c: Column, row: Row): { label: string; share?: number; pay: Pay }[] {
  if (row.group !== "vertical") return [];
  const get = f.of[c], s = d.shares[c === "next" ? "next" : "now"][row.id] ?? { mid: 0, support: 0 }, part = (id: string, by: number): Pay => { const p = get(id); return { fixed: p.fixed * by, variable: p.variable * by }; };
  return [{ label: "Own payroll", pay: get(row.id) }, ...SHARED_GROUPS.map((g) => { const by = g.id === "mid" ? s.mid : s.support; return { label: `Share of ${g.name.replace("Common Cost: ", "")}`, share: by, pay: part(g.id, by) }; })];
}

/** Payroll as a fraction of revenue, null without revenue. */
export const ofRevenue = (pay: number, revenue?: number) => (revenue && revenue > 0 ? pay / revenue : null);
/** How much payroll this year's revenue carries at the ratio of the AOP, less what the year is heading for. Below zero: payroll is ahead of
 *  revenue. `id` "" is the company. null where the AOP has no payroll or no revenue. */
export function headroom(d: PayrollYear, f: Figures, id = ""): number | null {
  const at = (c: Column) => ctc(id ? f.of[c](id) : f.sum(c)), ratio = ofRevenue(at("aop"), d.revenue.aop[id]);
  return ratio ? ratio * (d.revenue.year[id] ?? 0) - at("total") : null;
}

/** A period in words: "AOP FY 2026-27", "November 2026" is "Nov 2026" here, "the rest of FY 2026-27". */
export const periodLabel = (p: string) => (/ M\d\d$/.test(p) ? monthLabel(p.slice(0, 10), Number(p.slice(-2))) : p.endsWith(" EST") ? `the rest of ${p.slice(0, 10)}` : `AOP ${p}`);
