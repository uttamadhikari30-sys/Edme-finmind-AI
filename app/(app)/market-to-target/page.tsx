import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import MarketToTargetClient, { type MTTRow } from "@/components/market/market-to-target-client";
import { myVerticals } from "@/lib/own-vertical";
import NoVertical from "@/components/ui/no-vertical";
import VarianceAccountability from "@/components/market/variance-accountability";
import PathToAop from "@/components/market/path-to-aop";
import { loadBase } from "@/lib/aop/base";
import { attainment } from "@/lib/attainment";
import { istDate } from "@/lib/dept-costs/timeline";
import { loadRenewals, monthsLeft } from "@/lib/path-to-aop";
import { loadPerformance, type Perf } from "@/lib/performance";
import { isOf, rowsOf } from "@/lib/supabase/rows";
import { unitLabel } from "@/lib/scope";
import { unassigned, UNASSIGNED } from "@/lib/unassigned";
import { pendingFor, readVariance } from "@/lib/variance";

export const dynamic = "force-dynamic";

export default async function MarketToTargetPage() {
  await requireUser();
  const supabase = createClient();

  const { data: { user } } = await supabase.auth.getUser();
  const { data: membership, error } = (await supabase
    .from("org_members").select("org_id, role").eq("user_id", user?.id ?? "").limit(1).maybeSingle()) as
    { data: { org_id: string; role: string } | null; error: any };
  if (error) throw error;
  if (!membership) return null;
  const orgId = membership.org_id;
  const role = (membership.role || "").toLowerCase();

  const variance = await readVariance(supabase);
  const mine = role === "bh" && user ? await myVerticals(supabase, orgId, user.id) : null;
  if (mine && !mine.ids.length) {
    // A Managing Director whose directors' books are not open to them yet reviews their shortfalls here.
    if (!variance?.units.length) return <NoVertical />;
    return (
      <>
        <PageHeader title="Performance to Target" subtitle="Shortfalls against AOP in your team, and the recovery each director has committed to" />
        <VarianceAccountability board={variance} />
      </>
    );
  }

  const [unitsQ, perf, base] = await Promise.all([
    supabase.from("business_units").select("id, code, name").eq("org_id", orgId).order("code"),
    loadPerformance(supabase, orgId),
    loadBase(supabase, orgId, mine?.only),
  ]);

  const monthsElapsed = perf.months;
  const left = monthsLeft(perf.months);
  // The rest of the page does not depend on the policy register.
  const due = await loadRenewals(supabase, orgId, left, mine?.only).catch((e) => { console.error("path to AOP", e); return null; });
  // Whoever has to explain a shortfall can name the clients it will be recovered from.
  const toExplain = variance?.month ? pendingFor(variance).explain : [], lastMonth = variance?.months.at(-1)?.end;
  const open = toExplain.length && lastMonth
    ? (await Promise.all(toExplain.map((u) => loadRenewals(supabase, orgId, { from: variance!.month!.end, to: lastMonth }, u.id)))
        .catch((e) => { console.error("recovery clients", e); return []; })).flatMap((x) => x.renewals).filter((r) => r.status === "open" && r.expiry > variance!.month!.end && r.clientId !== r.id)
    : [];
  const pace = monthsElapsed / 12;

  const rowOf = (id: string, name: string, p: Perf, estimate: number): MTTRow => {
    const { revenue: actual, expense, fyRevAOP: target } = p, expected = target > 0 ? (estimate / target) * 100 : 0;
    return {
      id, name, actual, expense, target, estimate, expected,
      profit: actual - expense, margin: actual > 0 ? ((actual - expense) / actual) * 100 : 0,
      attain: target > 0 ? (actual / target) * 100 : 0, gap: target - actual,
      status: target > 0 ? attainment(expected) : null,
    };
  };
  const rows = rowsOf(unitsQ)
    .filter((b) => isOf(mine?.only, b.id))
    .map((b) => rowOf(b.id, unitLabel(b), perf.of(b.id), base.of(b.id).revenue))
    .filter((r) => r.actual || r.expense || r.target)
    .sort((a, b) => b.expected - a.expected);
  const onTrack = rows.filter((r) => r.status === "Ahead" || r.status === "On track").length, withAop = rows.filter((r) => r.target > 0).length;
  // Amounts without a vertical belong to the company, so its row makes the table add up to it.
  const rest = mine ? null : unassigned(perf, rows.map((r) => r.id));
  if (rest) rows.push({ ...rowOf("none", UNASSIGNED, rest, base.total.revenue - rows.reduce((t, r) => t + r.estimate, 0)), status: null });

  const sum = (k: "actual" | "target" | "expense" | "estimate") => rows.reduce((t, r) => t + r[k], 0);
  const total = rowOf("total", "Total", { revenue: sum("actual"), expense: sum("expense"), revAOP: 0, expAOP: 0, fyRevAOP: sum("target"), fyExpAOP: 0 }, sum("estimate"));

  return (
    <>
      <PageHeader
        title="Performance to Target"
        subtitle={mine?.one ? "Revenue, P&L and Latest Estimate of your vertical against the AOP" : mine ? "Revenue, P&L, shortfall and Latest Estimate of each of your verticals against the AOP" : "Revenue, P&L, shortfall and Latest Estimate of each vertical against the AOP"}
      />

      {variance && <VarianceAccountability board={variance} renewals={open} />}

      {!due && <p role="status" className="mb-4 rounded-lg border border-edred/20 bg-edred-50 px-4 py-2.5 text-[13px] font-semibold text-edred">The policy register could not be read, so the Path to AOP is not shown. Please refresh the page.</p>}
      {due && monthsElapsed > 0 && (
        <PathToAop units={rows.map((r) => ({ id: r.id, name: r.name, actual: r.actual, aop: r.target }))} renewals={due.renewals} period={perf.label} end={`Mar ${left.to.slice(0, 4)}`} today={istDate()} scoped={!!mine?.one} team={!!mine}
          sample={due.sample || !!variance?.units.some((u) => u.on_sample)} />
      )}

      <MarketToTargetClient
        rows={rows}
        pace={pace}
        monthsElapsed={monthsElapsed}
        scoped={!!mine?.one}
        totals={{ ...total, onTrack, count: withAop }}
      />

      <div className="mt-4">
        <AIInsightsCard
          page="market-to-target"
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            scope: mine ? (mine.one ? "single vertical" : `the verticals of ${mine.md}`) : "company-wide",
            months_elapsed: monthsElapsed,
            pace_pct: +(pace * 100).toFixed(0),
            attainment_pct: +total.attain.toFixed(0),
            latest_estimate_lakh: +(total.estimate / 1e5).toFixed(1),
            latest_estimate_pct_of_aop: +total.expected.toFixed(0),
            gap_to_aop_lakh: +(total.gap / 1e5).toFixed(1),
            revenue_lakh: +(total.actual / 1e5).toFixed(1),
            cost_lakh: +(total.expense / 1e5).toFixed(1),
            ebitda_lakh: +(total.profit / 1e5).toFixed(1),
            margin_pct: +total.margin.toFixed(1),
            verticals_on_track: onTrack,
            verticals_total: withAop,
            behind: rows.filter((r) => r.status === "Behind" || r.status === "At risk").map((r) => r.name),
            top: rows.filter((r) => r.status).slice(0, 3).map((r) => ({ name: r.name, attain_pct: +r.attain.toFixed(0), latest_estimate_pct_of_aop: +r.expected.toFixed(0), margin_pct: +r.margin.toFixed(0) })),
          }}
        />
      </div>
    </>
  );
}
