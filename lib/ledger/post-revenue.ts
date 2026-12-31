/** Books actual revenue and takes the figures it replaces out of the ledger.
 *  Nothing is deleted: a replaced entry becomes void, and every page counts posted entries only.
 *
 *  Sample entries are the ones set up before launch. They have no author; anything a
 *  person posts or uploads carries their name.
 *
 *  Two rules hold for every file. A later file takes the place of the earlier one for the same month,
 *  and the first actual figures of a kind take out all sample figures of that kind, so that a report
 *  never adds the two together. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";
import type { RevRead } from "@/lib/ledger/revenue-file";

export type Kind = "revenue" | "expense";
type Entry = { id: string; entry_number: string; created_by: string | null; period_id: string };
/** An entry with the kinds of account it holds. */
export type Held = Entry & { kinds: Kind[] };
const bits = <T,>(l: T[], n = 80) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));

/** Posted entries of these months that hold accounts of one type. */
async function entriesWith(supabase: SupabaseClient, orgId: string, periods: string[], type: Kind): Promise<Entry[]> {
  const lines = await fetchAll<any>((a, b) => supabase.from("journal_entry_lines")
    .select("id, chart_of_accounts!inner(account_type), journal_entries!inner(id, entry_number, created_by, period_id, org_id, status)")
    .eq("chart_of_accounts.account_type", type).eq("journal_entries.org_id", orgId).eq("journal_entries.status", "posted")
    .in("journal_entries.period_id", periods).order("id", { ascending: true }).range(a, b));
  return [...new Map(lines.map((l) => [l.journal_entries.id, l.journal_entries as Entry])).values()];
}

export async function setStatus(supabase: SupabaseClient, orgId: string, ids: string[], status: "posted" | "void") {
  for (const part of bits(ids)) {
    const { data, error } = await supabase.from("journal_entries").update({ status }).eq("org_id", orgId).in("id", part).select("id");
    if (error) throw error;
    if (data.length !== part.length) throw new Error("Some entries could not be changed.");
  }
}

export const REVENUE_FILE = "ACT-";
const loaded = (e: Entry) => e.entry_number.startsWith(REVENUE_FILE) || e.entry_number.startsWith("REV-");
const ledger = (e: Entry) => e.entry_number.startsWith("SUN-");

/** What this file would replace, for the check before saving. `year` holds the other months that are still open. */
export async function replacedBy(supabase: SupabaseClient, orgId: string, months: RevRead[], year: string[] = []) {
  const here = new Set(months.map((m) => m.month.id)), all = await entriesWith(supabase, orgId, [...new Set([...here, ...year])], "revenue");
  const inFile = all.filter((e) => here.has(e.period_id)), clash = inFile.find(ledger);
  return {
    entries: [...inFile.filter((e) => !e.created_by || loaded(e)), ...all.filter((e) => !e.created_by && !here.has(e.period_id))],
    /** Months the file leaves empty whose sample revenue goes as well. */
    rest: new Set(all.filter((e) => !e.created_by && !here.has(e.period_id)).map((e) => e.period_id)),
    clash: clash ? months.find((m) => m.month.id === clash.period_id)?.month.label ?? null : null,
    /** Entries people posted by hand; they stay, as adjustments. */
    kept: inFile.filter((e) => e.created_by && !loaded(e) && !ledger(e)).length,
  };
}

/** Every posted entry of these months that holds revenue or cost. */
export async function heldIn(supabase: SupabaseClient, orgId: string, periods: string[]): Promise<Held[]> {
  const by = new Map<string, Held>();
  for (const kind of ["revenue", "expense"] as const) for (const e of await entriesWith(supabase, orgId, periods, kind)) {
    const x = by.get(e.id);
    if (x) x.kinds.push(kind); else by.set(e.id, { ...e, kinds: [kind] });
  }
  return [...by.values()];
}

/** How a ledger or revenue-system file joins a month, so that nothing is counted twice. */
export type Join = { error: string; /** Entries that go once the file is posted. */ replace: string[]; /** An earlier file for the month is among them. */ again: boolean; /** Kinds whose sample figures go. */ sample: Kind[]; /** The month has its revenue by vertical: the file's income rows are not booked again. */ keep: boolean };
export function joinMonth(file: "ledger" | "revenue", kinds: Kind[], held: Held[], month: { id: string; label: string }): Join {
  const no = (error: string): Join => ({ error, replace: [], again: false, sample: [], keep: false });
  const here = held.filter((e) => e.created_by && e.period_id === month.id), books = here.filter(ledger), byVertical = here.filter(loaded);
  if (file === "revenue" && books.some((e) => e.kinds.includes("revenue"))) return no(`The SunSystem ledger of ${month.label} already includes its revenue. This file would count it twice.`);
  const keep = file === "ledger" && kinds.includes("revenue") && byVertical.length > 0, adds = keep ? kinds.filter((k) => k !== "revenue") : kinds;
  if (keep && !adds.length) return no(`The revenue of ${month.label} is already loaded by vertical, and this file holds no cost.`);
  const earlier = file === "revenue" ? byVertical : books.filter((e) => e.kinds.some((k) => adds.includes(k)));
  if (file === "ledger" && earlier.some((e) => e.kinds.some((k) => !adds.includes(k)))) return no(`${month.label} already has a SunSystem ledger with both revenue and cost. Upload the full ledger of the month, so that it can take the place of the earlier one.`);
  const sample = held.filter((e) => !e.created_by && e.kinds.some((k) => adds.includes(k)));
  return { error: "", replace: [...earlier, ...sample].map((e) => e.id), again: earlier.length > 0, sample: adds.filter((k) => sample.some((e) => e.kinds.includes(k))), keep };
}

/** Which of these months will have revenue and no cost once the file is posted. The year to date
 *  runs up to the last month that has both, so it shows too little cost while one of them is missing. */
export function costMissing(held: Held[], replace: string[], months: { id: string; label: string }[]): string[] {
  const gone = new Set(replace), has = (id: string, k: Kind) => held.some((e) => e.period_id === id && !gone.has(e.id) && e.kinds.includes(k));
  return months.filter((m) => has(m.id, "revenue") && !has(m.id, "expense")).map((m) => m.label);
}

export async function postRevenue(supabase: SupabaseClient, o: { orgId: string; userId: string; today: string; months: RevRead[]; replace: string[] }) {
  const { orgId, userId, months } = o, stamp = Date.now().toString(36).toUpperCase(), now = new Date().toISOString();
  const { data: acc, error: accErr } = await supabase.from("chart_of_accounts").select("id, account_code").eq("org_id", orgId).in("account_code", ["1100", "4000"]);
  if (accErr) throw accErr;
  const due = acc.find((a: any) => a.account_code === "1100")?.id, income = acc.find((a: any) => a.account_code === "4000")?.id;
  if (!due || !income) throw new Error("The accounts 1100 Trade Receivables and 4000 Brokerage Income are needed first.");

  const entries: any[] = [], lines: any[] = [];
  for (const m of months) for (const r of m.rows) {
    const id = crypto.randomUUID(), a = Math.abs(r.amount), back = r.amount < 0;
    entries.push({ id, org_id: orgId, entry_number: `${REVENUE_FILE}${stamp}-${m.month.end.slice(0, 7)}-${r.unit.code}`, entry_date: m.month.end < o.today ? m.month.end : o.today, period_id: m.month.id, business_unit_id: r.unit.id, description: `Actual revenue · ${r.unit.name} · ${m.month.label}`, status: "draft", created_by: userId });
    const line = (n: number, account: string, debit: boolean) => ({ journal_entry_id: id, line_number: n, account_id: account, business_unit_id: r.unit.id, description: n === 1 ? "Receivable" : "Brokerage income", debit_amount: debit ? a : 0, credit_amount: debit ? 0 : a });
    lines.push(line(1, due, !back), line(2, income, back));
  }
  const ids = entries.map((e) => e.id);
  let swapped = false;
  try {
    // Drafts are not counted anywhere, so nothing changes on screen until the swap.
    for (const part of bits(entries, 200)) { const { error } = await supabase.from("journal_entries").insert(part); if (error) throw error; }
    for (const part of bits(lines, 400)) { const { error } = await supabase.from("journal_entry_lines").insert(part); if (error) throw error; }
    swapped = true;
    await setStatus(supabase, orgId, o.replace, "void");
    const { data, error } = await supabase.from("journal_entries").update({ status: "posted", posted_by: userId, posted_at: now }).eq("org_id", orgId).like("entry_number", `${REVENUE_FILE}${stamp}-%`).select("id");
    if (error) throw error;
    if (data.length !== ids.length) throw new Error("Not every entry was posted.");
  } catch (e) {
    // Back to how it was: the new entries go, the replaced ones count again.
    for (const part of bits(ids)) await supabase.from("journal_entries").delete().eq("org_id", orgId).in("id", part);
    if (swapped) for (const part of bits(o.replace)) await supabase.from("journal_entries").update({ status: "posted" }).eq("org_id", orgId).in("id", part);
    throw e;
  }
  return { entries: ids.length, replaced: o.replace.length };
}
