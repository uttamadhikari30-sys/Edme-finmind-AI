import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { fetchAll } from "@/lib/supabase/fetch-all";
import PageHeader from "@/components/ui/page-header";
import ControlsClient from "@/components/controls/controls-client";
import { scanControls, type JE, type JEL } from "@/lib/controls/scan";
import { istDate } from "@/lib/dept-costs/timeline";

export const dynamic = "force-dynamic";

export default async function ControlsPage() {
  await requireUser();
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: membership } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user?.id ?? "")
    .limit(1)
    .single()) as { data: { org_id: string; role: string } | null };
  if (!membership) return null;
  const orgId = membership.org_id;

  // All entries (any status — needed for unposted-backlog detection)
  const entryRows = await fetchAll((f, t) =>
    supabase
      .from("journal_entries")
      .select("id, entry_number, entry_date, status, period_id, business_unit_id, description")
      .eq("org_id", orgId)
      .order("id", { ascending: true })
      .range(f, t)
  );

  // Posted lines with account classification
  const lineRows = await fetchAll((f, t) =>
    supabase
      .from("journal_entry_lines")
      .select(
        `id, journal_entry_id, account_id, business_unit_id, debit_amount, credit_amount, description,
         chart_of_accounts!inner(account_code, account_name, account_type),
         journal_entries!inner(status, org_id)`
      )
      .eq("journal_entries.status", "posted")
      .eq("journal_entries.org_id", orgId)
      .order("id", { ascending: true })
      .range(f, t)
  );

  const { data: bus } = await supabase
    .from("business_units")
    .select("id, code, name")
    .eq("org_id", orgId);
  const buName = new Map<string, string>((bus ?? []).map((b: any) => [b.id, `${b.code} · ${b.name}`]));

  const entries: JE[] = (entryRows ?? []).filter((e: any) => e.status === "draft" || e.status === "posted").map((e: any) => ({
    id: e.id,
    entry_number: e.entry_number,
    entry_date: e.entry_date,
    status: e.status,
    period_id: e.period_id,
    business_unit_id: e.business_unit_id,
    description: e.description,
  }));

  const lines: JEL[] = (lineRows ?? []).map((l: any) => ({
    id: l.id,
    journal_entry_id: l.journal_entry_id,
    account_id: l.account_id,
    business_unit_id: l.business_unit_id,
    debit: Number(l.debit_amount) || 0,
    credit: Number(l.credit_amount) || 0,
    description: l.description,
    account_code: l.chart_of_accounts?.account_code ?? "",
    account_name: l.chart_of_accounts?.account_name ?? "",
    account_type: l.chart_of_accounts?.account_type ?? "",
  }));

  const today = istDate();
  const { alerts, stats } = scanControls(entries, lines, { today, buName });

  return (
    <>
      <PageHeader
        title="Control Alerts"
        subtitle="Automated anomaly & control scan of the ledger — duplicates, outliers, unbalanced entries, unposted backlog."
      />
      <ControlsClient alerts={alerts} stats={stats} linesScanned={lines.length} />
    </>
  );
}
