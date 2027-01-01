/** What has changed on a sheet since it was submitted, line by line: during review, and while it is typed. No I/O here. */
import { lineKey, type Line } from "@/lib/dept-costs/model";
import { nameOf, sameName, vendorOf, type YearRow } from "@/lib/dept-costs/one-sheet";
import { isBlank, toRow, type Row } from "@/lib/dept-costs/sheet-edit";

/** A line as it was submitted (034). */
export type Was = Line;
/** A row with the submitted line it stands for; null for a line that was not on that sheet. */
export type Tracked = Row & { was?: Was | null };

type Named = Pick<Line, "vendor_name" | "expense_head" | "allocation" | "business_unit_id" | "remarks" | "source_key"> & { amount: number | null };
const plain = (s: string | null | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
/** How a line is found again: by this year's line that it continues, then by its name. Last by its amount, when the vendor or the
 *  head was changed. */
const WAYS: ((l: Named) => string | null)[] = [
  (l) => l.source_key && `${l.source_key}|${nameOf(l)}|${plain(l.remarks)}`, (l) => l.source_key && `${l.source_key}|${nameOf(l)}`, (l) => l.source_key || null,
  (l) => `${nameOf(l)}|${plain(l.remarks)}`, nameOf, lineKey,
  (l) => l.amount && `${plain(l.expense_head)}|${l.allocation}|${l.business_unit_id}|${l.amount}`, (l) => l.amount && `${plain(l.vendor_name)}|${l.allocation}|${l.business_unit_id}|${l.amount}`,
];
function find(lines: Named[], submitted: Was[], used: Set<number>): (Was | null)[] {
  const out: (Was | null)[] = lines.map(() => null);
  for (const way of WAYS) {
    const free = new Map<string, number[]>();
    submitted.forEach((l, i) => { const k = used.has(i) ? null : way({ ...l, amount: l.amount_inr }); if (k) free.set(k, [...(free.get(k) ?? []), i]); });
    lines.forEach((l, n) => {
      const k = out[n] ? null : way(l), i = k ? free.get(k)?.shift() : undefined;
      if (i !== undefined) { used.add(i); out[n] = submitted[i]; }
    });
  }
  return out;
}

/** The rows with what each was on the submitted sheet. A line of this year whose AOP was taken off is matched last. */
export function track(rows: Row[], submitted?: Was[]): Tracked[] {
  if (!submitted) return rows;
  const used = new Set<number>(), was = new Map<Row, Was | null>();
  for (const part of [rows.filter((r) => !isBlank(r)), rows.filter(isBlank)]) find(part.map((r) => ({ ...r, amount: isBlank(r) ? null : Number(r.amount_inr) })), submitted, used).forEach((w, i) => was.set(part[i], w));
  return rows.map((r) => ({ ...r, was: was.get(r) ?? null }));
}

/** What the line was when it was submitted, for each part that is different now. */
export type Diff = { vendor?: string; head?: string; charge?: Pick<Line, "allocation" | "business_unit_id">; remarks?: string; amount?: number };
export function diffOf(r: Tracked): Diff {
  const w = r.was;
  if (!w || isBlank(r)) return {};
  return {
    ...(!sameName(r.vendor_name, vendorOf(w, r.base)) && { vendor: w.vendor_name }), ...(!sameName(r.expense_head, w.expense_head) && { head: w.expense_head }),
    ...((r.allocation !== w.allocation || (r.allocation === "vertical" && r.business_unit_id !== w.business_unit_id)) && { charge: { allocation: w.allocation, business_unit_id: w.business_unit_id } }),
    ...(!sameName(r.remarks, w.remarks) && { remarks: w.remarks ?? "" }), ...(Math.abs(Number(r.amount_inr) - w.amount_inr) >= 0.005 && { amount: w.amount_inr }),
  };
}
/** What has happened to a row since the submission, or null. */
export function stateOf(r: Tracked): "added" | "changed" | "removed" | null {
  if (isBlank(r)) return r.was ? "removed" : null;
  return !r.was ? "added" : Object.keys(diffOf(r)).length ? "changed" : null;
}
/** Submitted lines that have no row any more. */
export const removedFrom = (rows: Tracked[], submitted: Was[]) => { const here = new Set(rows.map((r) => r.was)); return submitted.filter((l) => !here.has(l)); };
/** How many lines are not as submitted. */
export function countOf(rows: Tracked[], submitted: Was[]) {
  const n = { changed: 0, added: 0, removed: removedFrom(rows, submitted).length };
  for (const r of rows) { const s = stateOf(r); if (s) n[s]++; }
  return { ...n, all: n.changed + n.added + n.removed };
}
/** "2 lines changed, 1 added and 1 removed" */
export function countText({ changed, added, removed }: { changed: number; added: number; removed: number }): string {
  const parts = ([[changed, "changed"], [added, "added"], [removed, "removed"]] as const).filter(([n]) => n).map(([n, what], i) => (i ? `${n} ${what}` : `${n} line${n === 1 ? "" : "s"} ${what}`));
  return parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0] ?? "";
}

/** A row as it was submitted. */
export const putBack = (r: Tracked): Partial<Row> => {
  const w = r.was!, vendor_name = vendorOf(w, r.base);
  return { vendor_name, ...(!r.base && { party: vendor_name }), expense_head: w.expense_head, allocation: w.allocation, business_unit_id: w.business_unit_id, remarks: w.remarks, amount_inr: String(w.amount_inr), open: null };
};
/** A row for a submitted line that was removed. */
export function rowFor(w: Was, rows: Tracked[], year: YearRow[]): Tracked {
  const base = (w.source_key && year.find((y) => y.key === w.source_key)) || null;
  return { ...toRow({ ...w, vendor_name: vendorOf(w, base), base, first: !!base && !rows.some((r) => r.first && r.base?.key === base.key) }), was: w };
}
/** A line of this year without an AOP for next year. */
export const withoutNext = (r: Row): Partial<Row> => ({ amount_inr: "", vendor_name: r.party, expense_head: r.base!.expense_head, allocation: r.base!.allocation, business_unit_id: r.base!.business_unit_id, remarks: r.base!.remarks, open: null });
