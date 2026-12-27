import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import MarketToTargetClient, { type MTTRow } from "@/components/market/market-to-target-client";
import { ownVertical } from "@/lib/own-vertical";
import NoVertical from "@/components/ui/no-vertical";
import VarianceAccountability from "@/components/market/variance-accountability";
import PathToAop from "@/components/market/path-to-aop";
import { istDate } from "@/lib/dept-costs/timeline";
import { loadRenewals, monthsLeft } from "@/lib/path-to-aop";
import { loadPerformance } from "@/lib/performance";
import { loadVariance, pendingFor } from "@/lib/variance";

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

  const variance = await loadVariance(supabase);
  let scopeBuId: string | null = null;
  if (role === "bh" && user) {
    const mine = await ownVertical(supabase, orgId, user.id);
    if (!mine) {
      // A Managing Director without a vertical of their own reviews their team here.
      if (!variance?.units.length) return <NoVertical />;
      return (
        <>
          <PageHeader title="Performance to Target" subtitle="Shortfalls against AOP in your team, and the recovery each director has committed to" />
          <VarianceAccountability board={variance} />
        </>
      );
    }
    scopeBuId = mine.id;
  }

  const [{ data: bus }, perf] = await Promise.all([
    supabase.from("business_units").select("id, code, name, manager_user_id").eq("org_id", orgId).order("code"),
    loadPerformance(supabase, orgId),
  ]);

  const monthsElapsed = perf.months;
  const left = monthsLeft(perf.months);
  // The rest of the page does not depend on the policy register.
  const due = await loadRenewals(supabase, orgId, left, scopeBuId).catch((e) => { console.error("path to AOP", e); return null; });
  // Whoever has to explain a shortfall can name the clients it will be recovered from.
  const toExplain = variance?.month ? pendingFor(variance).explain : [], lastMonth = variance?.months.at(-1)?.end;
  const open = toExplain.length && lastMonth
    ? (await Promise.all(toExplain.map((u) => loadRenewals(supabase, orgId, { from: variance!.month!.end, to: lastMonth }, u.id)))
        .catch((e) => { console.error("recovery clients", e); return []; })).flatMap((x) => x.renewals).filter((r) => r.status === "open" && r.expiry > variance!.month!.end && r.clientId !== r.id)
    : [];
  const pace = monthsElapsed / 12;

  let rows: MTTRow[] = (bus ?? [])
    .map((b: any) => {
      const { revenue: actual, expense, fyRevAOP: target, fyExpAOP: targetExpense } = perf.of(b.id);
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
        title="Performance to Target"
        subtitle={scopeBuId ? "Revenue, P&L and run rate of your vertical against the AOP" : "Revenue, P&L, shortfall and full-year run rate of each vertical against the AOP"}
      />

      {variance && <VarianceAccountability board={variance} renewals={open} />}

      {due && monthsElapsed > 0 && (
        <PathToAop units={rows.map((r) => ({ id: r.id, name: r.name, actual: r.actual, aop: r.target }))} renewals={due.renewals} period={perf.label} end={`Mar ${left.to.slice(0, 4)}`} today={istDate()} scoped={!!scopeBuId}
          sample={due.sample || !!variance?.units.some((u) => u.on_sample)} />
      )}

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
          title="FINMIND Target Advisor"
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
