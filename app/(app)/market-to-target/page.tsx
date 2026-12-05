import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import MarketToTargetClient, { type MTTRow } from "@/components/market/market-to-target-client";

export const dynamic = "force-dynamic";

export default async function MarketToTargetPage() {
  await requireUser();
  const supabase = createClient();

  const { data: { user } } = await supabase.auth.getUser();
  const { data: membership } = (await supabase
    .from("org_members").select("org_id, role").eq("user_id", user?.id ?? "").limit(1).single()) as
    { data: { org_id: string; role: string } | null };
  if (!membership) return null;
  const orgId = membership.org_id;
  const role = (membership.role || "").toLowerCase();

  let scopeBuId: string | null = null;
  if (role === "bh" && user) {
    const { data: myBu } = await supabase
      .from("business_units").select("id").eq("org_id", orgId).eq("manager_user_id", user.id).maybeSingle();
    scopeBuId = (myBu as any)?.id ?? null;
  }

  // YTD actual revenue/expense + AOP revenue/expense target per vertical, aggregated
  // server-side (posted JE + budget lines both exceed the 1000-row API cap).
  const SENTINEL = "00000000-0000-0000-0000-000000000000";
  const [{ data: bus }, { data: cmp }] = await Promise.all([
    supabase.from("business_units").select("id, code, name, manager_user_id").eq("org_id", orgId).order("code"),
    supabase.rpc("fn_aop_vs_actual", { p_org_id: orgId, p_cy_fy: "FY 2026-27" }),
  ]);

  const actualByBu = new Map<string, number>();
  const targetByBu = new Map<string, number>();
  const actualExpByBu = new Map<string, number>();
  const targetExpByBu = new Map<string, number>();
  (cmp ?? []).forEach((r: any) => {
    if (!r.business_unit_id || r.business_unit_id === SENTINEL) return;
    actualByBu.set(r.business_unit_id, Number(r.actual_revenue));
    targetByBu.set(r.business_unit_id, Number(r.aop_revenue));
    actualExpByBu.set(r.business_unit_id, Number(r.actual_expense));
    targetExpByBu.set(r.business_unit_id, Number(r.aop_expense));
  });

  // Months elapsed in the FY (Apr–Mar) → pace
  const now = new Date();
  const fyMonthIdx = now.getMonth() >= 3 ? now.getMonth() - 3 : now.getMonth() + 9; // 0..11
  const monthsElapsed = Math.min(12, fyMonthIdx + 1);
  const pace = monthsElapsed / 12;

  let rows: MTTRow[] = (bus ?? [])
    .map((b: any) => {
      const actual = actualByBu.get(b.id) ?? 0;
      const target = targetByBu.get(b.id) ?? 0;
      const expense = actualExpByBu.get(b.id) ?? 0;
      const targetExpense = targetExpByBu.get(b.id) ?? 0;
      const profit = actual - expense;
      const margin = actual > 0 ? (profit / actual) * 100 : 0;
      const targetProfit = target - targetExpense;
      const attain = target > 0 ? (actual / target) * 100 : 0;
      const gap = Math.max(target - actual, 0);
      const runRate = monthsElapsed > 0 ? (actual / monthsElapsed) * 12 : 0;
      const projAttain = target > 0 ? (runRate / target) * 100 : 0;
      const status = projAttain >= 102 ? "Ahead" : projAttain >= 95 ? "On track" : projAttain >= 85 ? "At risk" : "Behind";
      return { id: b.id, name: b.name, code: b.code, actual, target, expense, profit, margin, targetProfit, attain, gap, runRate, projAttain, status };
    })
    .filter((r) => r.actual > 0 || r.target > 0);
  if (scopeBuId) rows = rows.filter((r) => r.id === scopeBuId);
  rows.sort((a, b) => b.projAttain - a.projAttain);

  const tot = rows.reduce(
    (t, r) => ({
      actual: t.actual + r.actual, target: t.target + r.target, expense: t.expense + r.expense,
      profit: t.profit + r.profit, gap: t.gap + r.gap, runRate: t.runRate + r.runRate,
    }),
    { actual: 0, target: 0, expense: 0, profit: 0, gap: 0, runRate: 0 }
  );
  const totAttain = tot.target > 0 ? (tot.actual / tot.target) * 100 : 0;
  const totProj = tot.target > 0 ? (tot.runRate / tot.target) * 100 : 0;
  const totMargin = tot.actual > 0 ? (tot.profit / tot.actual) * 100 : 0;
  const onTrack = rows.filter((r) => r.status === "Ahead" || r.status === "On track").length;

  return (
    <>
      <PageHeader
        title="Market to Target"
        subtitle={scopeBuId ? "Your vertical — revenue, P&L & pace vs AOP target" : "Each vertical — revenue, P&L, gap to close & full-year pace vs AOP target"}
      />

      <MarketToTargetClient
        rows={rows}
        pace={pace}
        monthsElapsed={monthsElapsed}
        scoped={!!scopeBuId}
        totals={{
          actual: tot.actual, target: tot.target, expense: tot.expense, profit: tot.profit,
          gap: tot.gap, runRate: tot.runRate, attain: totAttain, proj: totProj, margin: totMargin,
          onTrack, count: rows.length,
        }}
      />

      <div className="mt-4">
        <AIInsightsCard
          page="market-to-target"
          density="wide"
          title="🤖 FINMIND Target Advisor"
          context={{
            org: "Edme Insurance Brokers Limited",
            scope: scopeBuId ? "single vertical" : "company-wide",
            months_elapsed: monthsElapsed,
            pace_pct: +(pace * 100).toFixed(0),
            attainment_pct: +totAttain.toFixed(0),
            projected_attainment_pct: +totProj.toFixed(0),
            gap_to_close_lakh: +(tot.gap / 1e5).toFixed(1),
            revenue_lakh: +(tot.actual / 1e5).toFixed(1),
            cost_lakh: +(tot.expense / 1e5).toFixed(1),
            profit_lakh: +(tot.profit / 1e5).toFixed(1),
            margin_pct: +totMargin.toFixed(1),
            verticals_on_track: onTrack,
            verticals_total: rows.length,
            behind: rows.filter((r) => r.status === "Behind" || r.status === "At risk").map((r) => r.name),
            top: rows.slice(0, 3).map((r) => ({ name: r.name, attain_pct: +r.attain.toFixed(0), proj_pct: +r.projAttain.toFixed(0), margin_pct: +r.margin.toFixed(0) })),
          }}
        />
      </div>
    </>
  );
}
