/** Debtors and payables as uploaded: one row for each invoice. An invoice already recorded
 *  for the same party is updated, never added again, and a blank cell keeps what it has. */
import { readAmount } from "@/lib/amount";
import { pick } from "@/lib/csv";
import { norm, readDate } from "@/lib/policies/file";

export type Entry = {
  kind: "debtor" | "payable"; party: string; team: "corporate" | "ri" | "other"; invoice_no: string | null;
  invoice_date: string | null; due_date: string | null; amount: number; collected: number; notes: string | null;
};
export type Recorded = Entry & { id: string };
export const MAX_ROWS = 5000;

const KINDS = new Map<string, Entry["kind"]>([["debtor", "debtor"], ["debtors", "debtor"], ["receivable", "debtor"], ["receivables", "debtor"], ["payable", "payable"], ["payables", "payable"], ["creditor", "payable"], ["creditors", "payable"]]);
const TEAMS = new Map<string, Entry["team"]>([["corporate", "corporate"], ["ri", "ri"], ["reinsurance", "ri"], ["other", "other"], ["others", "other"]]);
export const tidy = (s: unknown) => String(s ?? "").replace(/\s+/g, " ").trim();

/** Two entries with the same key are one invoice. null without an invoice number. */
export const keyOf = (e: Pick<Entry, "kind" | "party" | "invoice_no">) => (tidy(e.invoice_no) ? [e.kind, tidy(e.party), tidy(e.invoice_no)].join("|").toLowerCase() : null);
export const statusOf = (e: Pick<Entry, "amount" | "collected">) => (e.collected <= 0 ? "open" : e.collected >= e.amount ? "settled" : "partial");

/** Why an entry cannot be saved, or null when it can. */
export function problem(e: Entry): string | null {
  if (!e.party) return "enter the party name.";
  if (!(e.amount > 0)) return "enter an amount above zero.";
  if (e.amount > 1e12) return "the amount is too large.";
  if (e.collected < 0) return "the amount collected cannot be negative.";
  if (e.collected > e.amount) return "the amount collected is more than the invoice amount.";
  if (e.invoice_date && e.due_date && e.due_date < e.invoice_date) return "the due date is before the invoice date.";
  return null;
}

const SHOW = 12;
/** An uploaded list against what is recorded. With one error nothing is saved. */
export function readDebtors(sheet: Record<string, string>[], have: Recorded[]): { add: Entry[]; update: Recorded[]; same: number } | { errors: string[] } {
  const known = new Map<string, Recorded[]>(), seen = new Map<string, number>(), errors: string[] = [], add: Entry[] = [], update: Recorded[] = [];
  for (const h of have) { const k = keyOf(h); if (k) known.set(k, [...(known.get(k) ?? []), h]); }
  let more = 0, same = 0;
  const rows = sheet.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [norm(k), String(v ?? "")])));
  if (!rows.some((r) => "party" in r) || !rows.some((r) => "invoice" in r || "invoice no" in r || "invoice number" in r || "invoice_no" in r)) return { errors: ["The columns Kind, Party and Invoice were not found. Please use the template."] };

  rows.forEach((r, i) => {
    const n = i + 2, get = (...heads: string[]) => tidy(pick(r, ...heads)), bad = (m: string) => { errors.length < SHOW ? errors.push(`Row ${n}: ${m}`) : more++; };
    if (tidy(Object.values(r)[0]).startsWith("#")) return; // the note under the template
    const kind = KINDS.get(get("kind", "type").toLowerCase()), party = get("party"), no = get("invoice", "invoice no", "invoice number", "invoice_no");
    if (!kind) return bad("enter Debtor or Payable under Kind.");
    if (!party) return bad("enter the party name.");
    if (!no) return bad("enter the invoice number. It identifies the entry when the list is uploaded again.");
    if (/^\d(\.\d+)?e\+\d+$/i.test(no)) return bad(`Excel has changed the digits of invoice number ${no}. Format the column as Text and enter it again.`);
    const key = keyOf({ kind, party, invoice_no: no })!, twice = seen.get(key), found = known.get(key) ?? [], was = found[0] as Recorded | undefined;
    if (twice) return bad(`invoice ${no} of ${party} is also on row ${twice}. Keep one row for each invoice.`);
    seen.set(key, n);
    if (found.length > 1) return bad(`invoice ${no} of ${party} is recorded ${found.length} times. Delete the extra entries first.`);

    const wrong: string[] = [], typed = get("team"), team = typed ? TEAMS.get(norm(typed)) : was?.team ?? (kind === "payable" ? "other" : undefined);
    if (!team) return bad(typed ? `the team "${typed}" is not known. Enter Corporate, RI or Other.` : "enter the team: Corporate, RI or Other.");
    const date = (what: string, now: string | null | undefined, ...heads: string[]) => {
      const t = get(...heads), d = t ? readDate(t) : now ?? null;
      if (t && !d) wrong.push(`the ${what} "${t}" is not a date. Enter it as 31-03-2027.`);
      return d;
    };
    const money = (what: string, now: number | undefined, ...heads: string[]) => {
      const t = get(...heads), v = t ? readAmount(t) : now ?? 0;
      if (v === null) wrong.push(`the ${what} "${t}" is not an amount.`);
      return v ?? 0;
    };
    const e: Entry = {
      kind, party: was?.party ?? party, team, invoice_no: was?.invoice_no ?? no,
      invoice_date: date("invoice date", was?.invoice_date, "invoice date", "invoice_date"), due_date: date("due date", was?.due_date, "due date", "due_date"),
      amount: money("amount", was?.amount, "amount", "invoice amount"), collected: money("amount collected", was?.collected, "collected", "amount collected"), notes: get("notes") || was?.notes || null,
    };
    const why = wrong[0] ?? problem(e);
    if (why) return bad(why);
    if (!was) add.push(e);
    else if ((["team", "invoice_date", "due_date", "amount", "collected", "notes"] as const).every((k) => (was[k] ?? null) === e[k])) same++;
    else update.push({ ...e, id: was.id });
  });
  if (more) errors.push(`${more} more ${more === 1 ? "row needs" : "rows need"} attention.`);
  return errors.length ? { errors } : seen.size ? { add, update, same } : { errors: ["The file does not contain any entries."] };
}
