/** Books actual revenue and takes the figures it replaces out of the ledger.
 *  Nothing is deleted: a replaced entry becomes void, and every page counts posted entries only.
 *
 *  Sample entries are the ones set up before launch. They have no author; anything a
 *  person posts or uploads carries their name. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";
import type { RevRead } from "@/lib/ledger/revenue-file";

type Entry = { id: string; entry_number: string; created_by: string | null; period_id: string };
const bits = <T,>(l: T[], n = 80) => Array.from({ length: Math.ceil(l.length / n) }, (_, i) => l.slice(i * n, i * n + n));

/** Posted entries of these months that hold accounts of one type. */
async function entriesWith(supabase: SupabaseClient, orgId: string, periods: string[], type: "revenue" | "expense"): Promise<Entry[]> {
  const lines = await fetchAll<any>((a, b) => supabase.from("journal_entry_lines")
    .select("id, chart_of_accounts!inner(account_type), journal_entries!inner(id, entry_number, created_by, period_id, org_id, status)")
    .eq("chart_of_accounts.account_type", type).eq("journal_entries.org_id", orgId).eq("journal_entries.status", "posted")
    .in("journal_entries.period_id", periods).order("id", { ascending: true }).range(a, b));
  return [...new Map(lines.map((l) => [l.journal_entries.id, l.journal_entries as Entry])).values()];
}

async function setStatus(supabase: SupabaseClient, orgId: string, ids: string[], status: "posted" | "void") {
  for (const part of bits(ids)) {
    const { data, error } = await supabase.from("journal_entries").update({ status }).eq("org_id", orgId).in("id", part).select("id");
    if (error) throw error;
    if (data.length !== part.length) throw new Error("Some entries could not be changed.");
  }
}

/** Takes the sample entries of a month out once real ones for it are in. */
export async function retireSample(supabase: SupabaseClient, orgId: string, period: string, types: ("revenue" | "expense")[]): Promise<number> {
  const ids = new Set<string>();
  for (const t of types) for (const e of await entriesWith(supabase, orgId, [period], t)) if (!e.created_by) ids.add(e.id);
  await setStatus(supabase, orgId, [...ids], "void");
  return ids.size;
}

export const REVENUE_FILE = "ACT-";
const loaded = (e: Entry) => e.entry_number.startsWith(REVENUE_FILE) || e.entry_number.startsWith("REV-");

/** What this file would replace, for the check before saving. */
export async function replacedBy(supabase: SupabaseClient, orgId: string, months: RevRead[]) {
  const all = await entriesWith(supabase, orgId, months.map((m) => m.month.id), "revenue");
  const clash = all.find((e) => e.entry_number.startsWith("SUN-"));
  return {
    entries: all.filter((e) => !e.created_by || loaded(e)),
    clash: clash ? months.find((m) => m.month.id === clash.period_id)?.month.label ?? null : null,
    /** Entries people posted by hand; they stay, as adjustments. */
    kept: all.filter((e) => e.created_by && !loaded(e) && !e.entry_number.startsWith("SUN-")).length,
  };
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
