import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { scanControls, type JE, type JEL } from "@/lib/controls/scan";
import { istDate } from "@/lib/dept-costs/timeline";

/** Reads the ledger and returns what looks unusual in it. */
export async function loadControls(supabase: SupabaseClient, orgId: string) {
  const [entries, lines, bus] = await Promise.all([
    fetchAll<any>((f, t) => supabase.from("journal_entries").select("id, entry_number, entry_date, status, period_id, business_unit_id, description").eq("org_id", orgId).in("status", ["draft", "posted"]).order("id", { ascending: true }).range(f, t)),
    fetchAll<any>((f, t) =>
      supabase.from("journal_entry_lines")
        .select("id, journal_entry_id, account_id, business_unit_id, debit_amount, credit_amount, description, chart_of_accounts!inner(account_code, account_name, account_type), journal_entries!inner(status, org_id)")
        .eq("journal_entries.status", "posted").eq("journal_entries.org_id", orgId).order("id", { ascending: true }).range(f, t)),
    supabase.from("business_units").select("id, code, name").eq("org_id", orgId),
  ]);
  if (bus.error) throw bus.error;
  const posted = lines.map((l): JEL => ({
    id: l.id, journal_entry_id: l.journal_entry_id, account_id: l.account_id, business_unit_id: l.business_unit_id, debit: Number(l.debit_amount) || 0, credit: Number(l.credit_amount) || 0, description: l.description,
    account_code: l.chart_of_accounts?.account_code ?? "", account_name: l.chart_of_accounts?.account_name ?? "", account_type: l.chart_of_accounts?.account_type ?? "",
  }));
  return { ...scanControls(entries as JE[], posted, { today: istDate(), buName: new Map(((bus.data as any[]) ?? []).map((b) => [b.id, `${b.code} · ${b.name}`])) }), linesScanned: posted.length };
}
