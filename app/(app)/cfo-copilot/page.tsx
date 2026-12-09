import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { fetchAll } from "@/lib/supabase/fetch-all";
import PageHeader from "@/components/ui/page-header";
import CfoCopilotClient from "@/components/ai/cfo-copilot-client";
import { buildBoardBrief, type VerticalPerf } from "@/lib/ai/board-brief";

export const dynamic = "force-dynamic";

export default async function CfoCopilotPage() {
  await requireUser();
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: membership } = (await supabase
    .from("org_members")
    .select("org_id, role, organizations(name)")
    .eq("user_id", user?.id ?? "")
    .limit(1)
    .single()) as { data: { org_id: string; role: string; organizations: any } | null };
  if (!membership) return null;
  const orgId = membership.org_id;
  const orgName = membership.organizations?.name ?? "Edme Insurance Brokers Limited";

  const today = new Date().toISOString().slice(0, 10);

  const { data: periods } = await supabase
    .from("fiscal_periods")
    .select("id, period_label, start_date, end_date")
    .eq("org_id", orgId)
    .order("start_date");
  const periodList = periods ?? [];
  const current = periodList.find((p: any) => p.start_date <= today && p.end_date >= today);
  const ytdPeriods = periodList.filter((p: any) => p.end_date <= today);
  const ytdIds = new Set(ytdPeriods.map((p: any) => p.id));
  const currentId = current?.id ?? null;

  // Posted lines
  const lines = await fetchAll((f, t) =>
    supabase
      .from("journal_entry_lines")
      .select(
        `id, debit_amount, credit_amount, business_unit_id,
         chart_of_accounts!inner(account_type),
         journal_entries!inner(status, org_id, period_id)`
      )
      .eq("journal_entries.status", "posted")
      .eq("journal_entries.org_id", orgId)
      .order("id", { ascending: true })
      .range(f, t)
  );

  // Budget (AOP) lines
  const { data: budgets } = await supabase
    .from("budgets")
    .select("id")
    .eq("org_id", orgId)
    .order("created_at", { ascending: false })
    .limit(1);
  const budgetLines = budgets?.[0]
    ? await fetchAll((f, t) =>
        supabase
          .from("budget_lines")
          .select("id, amount, period_id, business_unit_id, chart_of_accounts!inner(account_type)")
          .eq("budget_id", budgets[0].id)
          .order("id", { ascending: true })
          .range(f, t)
      )
    : [];

  const { data: bus } = await supabase.from("business_units").select("id, code, name").eq("org_id", orgId);
  const buName = new Map<string, string>((bus ?? []).map((b: any) => [b.id, b.name]));

  // ---- aggregate actuals ----
  let ytdRevenue = 0, ytdExpense = 0, ftmRevenue = 0, ftmExpense = 0;
  const revByBuYtd = new Map<string, number>();
  const revByPeriod = new Map<string, number>();
  for (const l of lines as any[]) {
    const isRev = l.chart_of_accounts?.account_type === "revenue";
    const isExp = l.chart_of_accounts?.account_type === "expense";
    const dr = Number(l.debit_amount) || 0;
    const cr = Number(l.credit_amount) || 0;
    const pid = l.journal_entries?.period_id;
    const revVal = cr - dr;
    const expVal = dr - cr;
    if (ytdIds.has(pid)) {
      if (isRev) {
        ytdRevenue += revVal;
        if (l.business_unit_id) revByBuYtd.set(l.business_unit_id, (revByBuYtd.get(l.business_unit_id) ?? 0) + revVal);
      }
      if (isExp) ytdExpense += expVal;
    }
    if (pid === currentId) {
      if (isRev) ftmRevenue += revVal;
      if (isExp) ftmExpense += expVal;
    }
    if (isRev && pid) revByPeriod.set(pid, (revByPeriod.get(pid) ?? 0) + revVal);
  }

  // ---- aggregate AOP ----
  let ytdAOP = 0, ftmAOP = 0;
  const aopByBuYtd = new Map<string, number>();
  for (const b of budgetLines as any[]) {
    if (b.chart_of_accounts?.account_type !== "revenue") continue;
    const amt = Number(b.amount) || 0;
    if (ytdIds.has(b.period_id)) {
      ytdAOP += amt;
      if (b.business_unit_id) aopByBuYtd.set(b.business_unit_id, (aopByBuYtd.get(b.business_unit_id) ?? 0) + amt);
    }
    if (b.period_id === currentId) ftmAOP += amt;
  }

  // MoM delta: latest vs prior actual month
  const actualMonthIds = ytdPeriods.map((p: any) => p.id);
  const lastId = actualMonthIds[actualMonthIds.length - 1];
  const prevId = actualMonthIds[actualMonthIds.length - 2];
  const lastRev = lastId ? revByPeriod.get(lastId) ?? 0 : 0;
  const prevRev = prevId ? revByPeriod.get(prevId) ?? 0 : 0;
  const momDeltaPct = prevRev > 0 ? ((lastRev - prevRev) / prevRev) * 100 : null;

  const verticals: VerticalPerf[] = [...revByBuYtd.entries()].map(([buId, rev]) => {
    const aop = aopByBuYtd.get(buId) ?? 0;
    return {
      name: buName.get(buId) ?? "—",
      revenue: rev,
      aop,
      varPct: aop > 0 ? ((rev - aop) / aop) * 100 : null,
    };
  });

  const ytdNet = ytdRevenue - ytdExpense;
  const ftmNet = ftmRevenue - ftmExpense;

  const brief = buildBoardBrief({
    orgName,
    periodLabel: current?.period_label ?? ytdPeriods.at(-1)?.period_label ?? "the period",
    monthsActual: ytdPeriods.length,
    ytdRevenue,
    ytdAOP,
    ytdNet,
    ytdMargin: ytdRevenue > 0 ? (ytdNet / ytdRevenue) * 100 : 0,
    ftmRevenue,
    ftmAOP,
    ftmMargin: ftmRevenue > 0 ? (ftmNet / ftmRevenue) * 100 : 0,
    momDeltaPct,
    verticals,
  });

  return (
    <>
      <PageHeader
        title="CFO Copilot"
        subtitle="Auto-written board commentary — generated live from this period's numbers."
      />
      <CfoCopilotClient
        brief={brief}
        figures={{
          ytdRevenue,
          ytdAOP,
          ytdNet,
          ytdMargin: ytdRevenue > 0 ? (ytdNet / ytdRevenue) * 100 : 0,
          periodLabel: current?.period_label ?? "",
        }}
      />
    </>
  );
}
