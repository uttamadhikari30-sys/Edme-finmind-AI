/** What is typed on a department's sheet, and what one Save sends. This year's part (vendor names, and
 *  expenses that are not in the AOP) and next year's AOP share the same rows. No I/O here. */
import { lineProblem, unitOf, type Line } from "@/lib/dept-costs/model";
import { addedKey, nameOf, sameName, sheetRows, type Added, type Renamed, type SheetRow, type YearRow } from "@/lib/dept-costs/one-sheet";
import type { FileRow } from "@/lib/dept-costs/read-sheet";

/** One row as typed. `amount_inr` is next year's AOP, `rest` the months left (empty = the estimate) and `ytd` the
 *  actual to date of an expense outside the AOP. `party` is this year's vendor, `vendor_name` next year's. */
export type Row = Omit<SheetRow, "amount_inr" | "ytd" | "left"> & {
  id: number; amount_inr: string; rest: string; ytd: string; party: string;
  /** The id of an expense added this year. */ added: string | null;
  /** The vendor is being changed, from this year or from next year only; `party` and `vendor` are what they were. */
  open: { from: "year" | "next"; party: string; vendor: string } | null;
};
export type Stored = { names: Renamed[]; added: Added[] };

let seq = 0;
const text = (n: number | null | undefined) => (n == null ? "" : String(n)), num = (s: string) => Number(s) || 0;
export const toRow = ({ amount_inr, ytd: _ytd, left: _left, ...l }: SheetRow): Row => ({
  ...l, id: ++seq, amount_inr: text(amount_inr), rest: l.first ? text(l.base?.entered) : "", ytd: l.first && l.base?.added ? text(l.base.ytd || null) : "",
  party: l.base?.vendor_name ?? l.vendor_name, added: l.first ? l.base?.added ?? null : null, open: null,
});
/** What every line of a sheet is charged to, when that is not chosen: a vertical's Sales Team sheet is its own cost. */
export const fixedCharge = (sheet: string): Pick<Line, "allocation" | "business_unit_id"> | null => { const unit = unitOf(sheet); return unit ? { allocation: "vertical", business_unit_id: unit } : null; };
export const blank = (sheet: string): Row => toRow({ vendor_name: "", expense_head: "", amount_inr: null, ...(fixedCharge(sheet) ?? { allocation: "common", business_unit_id: null }), remarks: null, base: null, first: false });

/** No AOP for next year. */
export const isBlank = (r: Row) => r.amount_inr.trim() === "";
/** Not a line of this year's AOP, so its cost of this year is typed here. */
export const isOwn = (r: Row) => !r.base || !!r.added;
/** An expense of this year outside the AOP: stored already, or with a cost typed. */
export const inYear = (r: Row) => !!r.added && (!!r.base || num(r.ytd) > 0 || num(r.rest) > 0);
/** A cost of this year on a row that had none makes it an expense of this year. */
export const typeCost = (r: Row, p: Partial<Pick<Row, "ytd" | "rest">>): Partial<Row> => (r.base || r.added ? p : { ...p, added: crypto.randomUUID() });

/** This year's figures of a row, with what is typed. */
export function thisYearOf(r: Row, last: number): Pick<YearRow, "aop" | "ytd" | "auto" | "rest" | "total"> | null {
  if (r.first && r.base && !r.added) {
    const rest = r.rest.trim() === "" ? r.base.auto : num(r.rest);
    return { aop: r.base.aop, ytd: r.base.ytd, auto: r.base.auto, rest, total: r.base.ytd + rest };
  }
  if (!inYear(r)) return null;
  const ytd = num(r.ytd), auto = last ? Math.round((ytd / last) * (12 - last)) : 0, rest = last >= 12 ? 0 : r.rest.trim() === "" ? auto : num(r.rest);
  return { aop: null, ytd, auto, rest, total: ytd + rest };
}

/** The name a line was planned under, before any change this year. */
export const planned = (r: Row) => (r.base ? r.base.before ?? r.base.vendor_name : r.party);
/** Opens the vendor name for a change in the years that can be changed here. */
export const openVendor = (r: Row, year: boolean, next: boolean): Partial<Row> => ({ open: { from: !next || (year && r.first && sameName(r.party, r.vendor_name)) ? "year" : "next", party: r.party, vendor: r.vendor_name } });
/** Next year's vendor follows this year's unless it was another one already. */
export function typeVendor(r: Row, v: string, from = r.open?.from ?? "next"): Partial<Row> {
  if (!r.base) return { party: v, vendor_name: v };
  const was = r.open ?? { party: r.party, vendor: r.vendor_name }, open = r.open && { ...r.open, from };
  return from === "next" ? { open, party: was.party, vendor_name: v } : { open, party: v, vendor_name: sameName(was.party, was.vendor) ? v : was.vendor };
}
/** Back to the name it was planned under, in the years that can be changed here. */
export const keepVendor = (r: Row, year: boolean, next: boolean): Partial<Row> => {
  const party = year && r.first ? planned(r) : r.open?.party ?? r.party, follows = sameName(r.party, r.vendor_name);
  return { open: null, party, vendor_name: next || follows ? party : r.vendor_name };
};

/** Next year's fields differ from this year's line. */
const edited = (r: Row) => !r.base || !sameName(r.vendor_name, r.party) || (["expense_head", "allocation", "business_unit_id", "remarks"] as const).some((k) => (r[k] ?? "").toString().trim() !== (r.base![k] ?? "").toString().trim());
/** What is missing on a row, or null. A line of this year left without an AOP is not carried into next year. */
export function problemOf(r: Row): string | null {
  if (r.first && r.base && !r.party.trim()) return "Enter the vendor name";
  if (inYear(r) && isBlank(r)) return lineProblem({ ...r, vendor_name: r.party, amount_inr: 0 });
  if (isBlank(r) && r.first && !edited(r)) return null;
  return lineProblem(r);
}

const charge = (r: Pick<Row, "allocation" | "business_unit_id">) => ({ allocation: r.allocation, business_unit_id: r.allocation === "vertical" ? r.business_unit_id : null });
/** This year's part of a save: all vendor names changed and all expenses added, as they now stand. `next`: next year's
 *  part can be changed too; without it, a line that has an AOP there keeps its head and its vertical. */
export function yearPart(rows: Row[], stored: Stored, last: number, next: boolean) {
  const names = new Map(stored.names.map((n) => [n.line_key, n.vendor_name]));
  for (const r of rows) {
    if (!r.first || !r.base || r.added || r.party.trim() === r.base.vendor_name) continue;
    if (r.base.named) names.delete(r.base.named);
    if (r.party.trim() !== planned(r)) names.set(r.base.key, r.party.trim());
  }
  const added = rows.filter(inYear).map((r) => {
    const was = stored.added.find((a) => a.id === r.added), of = was && !next && !isBlank(r) ? was : r, rest = r.rest.trim() === "" || last >= 12 ? null : num(r.rest);
    // A figure left as it was keeps the month it was typed in.
    const kept = !!was && !!r.base && r.rest === text(r.base.entered);
    return { id: r.added!, vendor_name: r.party.trim(), expense_head: of.expense_head.trim(), ...charge(of), remarks: of.remarks, ytd_inr: num(r.ytd), rest_inr: kept ? was.rest_inr : rest, rest_from: kept ? was.rest_from : rest === null ? null : last + 1 };
  });
  return { names: [...names].map(([key, vendor_name]) => ({ key, vendor_name })), added };
}
/** Next year's part: its AOP, and what the department expects for the months left of this year. */
export const nextPart = (rows: Row[], last: number) => ({
  lines: rows.filter((r) => !isBlank(r)).map((r) => ({ vendor_name: r.vendor_name, expense_head: r.expense_head, amount_inr: Number(r.amount_inr), ...charge(r), remarks: r.remarks, source_key: inYear(r) ? addedKey(r.added!) : r.source_key ?? null })),
  estimates: last >= 12 ? [] : rows.filter((r) => r.first && r.base && !r.added && r.rest.trim() !== "").map((r) => ({ key: r.base!.key, from_month: last + 1, amount_inr: num(r.rest) })),
});

/** The rows after an upload. A line that continues one of this year's stays on its row, whatever it is called now.
 *  The file also carries our own figures of this year: only one that differs was typed by the department. `same`
 *  says which of its columns are for the months of this sheet. */
export function fromFile(old: Row[], list: FileRow[], year: YearRow[], same: { ytd: boolean; left: boolean }): Row[] {
  const had = new Map(old.filter((r) => r.first && r.base).map((r) => [r.base!.key, r]));
  const rows = sheetRows(year, list.map(({ amounts, ...l }) => ({ ...l, amount_inr: amounts[0] }))).map((s) => {
    const r = toRow(s), b = s.first ? s.base : null, was = b && had.get(b.key), left = same.left ? s.left : undefined, ytd = same.ytd ? s.ytd : undefined;
    if (b) {
      r.rest = left === undefined ? was?.rest ?? "" : left === null || Math.abs(left - b.auto) < 1 ? "" : text(left);
      if (r.added) r.ytd = ytd == null || Math.abs(ytd - b.ytd) < 1 ? was?.ytd ?? r.ytd : text(ytd);
      if (was && was.party !== r.party) { if (sameName(r.vendor_name, r.party)) r.vendor_name = was.party; r.party = was.party; }
    } else if (!s.base && ((ytd ?? 0) > 0 || (left ?? 0) > 0)) Object.assign(r, { added: crypto.randomUUID(), ytd: text(ytd || null), rest: text(left || null) });
    return r;
  });
  // Expenses of this year that were typed on screen and not saved yet stay.
  for (const r of old) if (!r.base && inYear(r)) {
    const twin = rows.find((x) => !x.base && nameOf(x) === nameOf(r));
    if (twin) Object.assign(twin, { added: r.added, ytd: twin.ytd || r.ytd, rest: twin.rest || r.rest }); else rows.push({ ...r, amount_inr: "" });
  }
  return rows;
}
