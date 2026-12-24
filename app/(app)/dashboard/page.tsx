import { countLate } from "@/lib/dept-costs/server";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import MonthlyPLChart from "@/components/charts/monthly-pl-chart";
import DashboardControls from "@/components/dashboard/dashboard-controls";
import BentoHero from "@/components/dashboard/bento-hero";
import InsightStrip, { type Insight } from "@/components/dashboard/insight-strip";
import MiniIndiaSpark from "@/components/dashboard/mini-india-spark";
import { loadSalesData, rollup } from "@/lib/sales/policy-rollups";
import type { ScoreRow } from "@/components/dashboard/performer-board";
import VerticalHeatmap from "@/components/dashboard/vertical-heatmap";
import SegmentMix from "@/components/dashboard/segment-mix";
import BhTargetPopup from "@/components/dashboard/bh-target-popup";
import AIInsightsCard from "@/components/ai/ai-insights-card";

export const dynamic = "force-dynamic";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams?: { bu?: string; p?: string };
}) {
  await requireUser();
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: membership } = (await supabase
    .from("org_members")
    .select("org_id, role, full_name, organizations(name)")
    .eq("user_id", user?.id ?? "")
    .limit(1)
    .single()) as { data: any };

  if (!membership) return null;
  const orgId = membership.org_id;
  const role = membership.role as string;
  const org = membership.organizations as { name: string };

  const { data: verticalsList } = await supabase
    .from("business_units")
    .select("id, code, name, company_id")
    .eq("org_id", orgId)
    .eq("is_active", true)
    .order("code");

  const { data: companiesList } = await supabase
    .from("companies")
    .select("id, name, short_code, is_active, sort_order")
    .eq("org_id", orgId)
    .eq("is_active", true)
    .order("sort_order");

  const displayName =
    (membership.full_name as string | null) ||
    (user?.user_metadata?.full_name as string | undefined) ||
    user?.email?.split("@")[0] ||
    "Team";

  // Current period
  const today = new Date().toISOString().slice(0, 10);
  const { data: periodToday } = await supabase
    .from("fiscal_periods")
    .select("id, period_label, start_date")
    .eq("org_id", orgId)
    .lte("start_date", today)
    .gte("end_date", today)
    .maybeSingle();

  // Role-based scope: a Business Head sees only their own vertical (locked).
  // Admins (owner/cfo/ceo) can drill into any vertical via the ?bu= View dropdown.
  let scopeBU: { id: string; name: string } | null = null;
  let bhLocked = false;
  if (role === "bh" && user) {
    const { data: bu } = await supabase
      .from("business_units")
      .select("id, name")
      .eq("org_id", orgId)
      .eq("manager_user_id", user.id)
      .maybeSingle();
    if (bu) { scopeBU = bu as { id: string; name: string }; bhLocked = true; }
  } else if (searchParams?.bu) {
    const sel = ((verticalsList as any[]) ?? []).find((v) => v.id === searchParams.bu);
    if (sel) scopeBU = { id: sel.id, name: sel.name };
  }

  let kpis: any = null;
  if (periodToday) {
    if (scopeBU) {
      const { data } = await supabase.rpc("fn_bu_kpis", {
        p_org_id: orgId,
        p_period_id: periodToday.id,
        p_bu: scopeBU.id,
      });
      kpis = data?.[0] ?? null;
    } else {
      const { data } = await supabase.rpc("fn_dashboard_kpis", {
        p_org_id: orgId,
        p_period_id: periodToday.id,
      });
      kpis = data?.[0] ?? null;
    }
  }

  // Monthly trend (scoped to the BH's vertical when applicable)
  const { data: monthlyRaw } = scopeBU
    ? await supabase.rpc("fn_bu_monthly", { p_org_id: orgId, p_bu: scopeBU.id })
    : await supabase.rpc("fn_monthly_pl", { p_org_id: orgId });
  const monthly = (monthlyRaw ?? []).map((r: any) => ({
    period_label: r.period_label,
    start_date: (r.start_date as string) ?? null,
    revenue: Number(r.revenue),
    expense: Number(r.expense),
    net_income: Number(r.net_income),
  }));

  // Per-vertical scorecard (actual vs AOP) — powers admin Top/Bottom-5 + BH popup
  let scorecard: ScoreRow[] = [];
  if (periodToday) {
    const { data } = await supabase.rpc("fn_vertical_scorecard", {
      p_org_id: orgId,
      p_period_id: periodToday.id,
    });
    scorecard = (data as ScoreRow[]) ?? [];
  }
  const isCompanyView = ["owner", "cfo", "ceo"].includes(role) && !scopeBU;
  const best = scorecard[0];
  const last = scorecard.length > 1 ? scorecard[scorecard.length - 1] : undefined;
  const bhRow = scopeBU ? scorecard.find((r) => r.bu_id === scopeBU!.id) ?? null : null;

  // Product mix — brokerage by line of business (current FY, scoped to BH's vertical)
  let prodQ = supabase
    .from("policies")
    .select("brokerage_amt, product_lines(code, name)")
    .eq("org_id", orgId)
    .eq("fiscal_year", "FY 2026-27");
  if (scopeBU) prodQ = prodQ.eq("business_unit_id", scopeBU.id);
  const { data: prodRows } = await prodQ;
  const prodMap = new Map<string, number>();
  (prodRows ?? []).forEach((p: any) => {
    const key = p.product_lines?.code ?? "—";
    prodMap.set(key, (prodMap.get(key) ?? 0) + (Number(p.brokerage_amt) || 0));
  });
  const productMix = [...prodMap.entries()].map(([label, value]) => ({ label, value }));

  // One period drives every headline figure: this month, or the year to date.
  const ytd = searchParams?.p === "ytd";
  const upTo = monthly.findIndex((m: any) => m.period_label === periodToday?.period_label);
  const ytdMonths = upTo >= 0 ? monthly.slice(0, upTo + 1) : monthly;
  const sum = (k: "revenue" | "expense" | "net_income") => ytdMonths.reduce((t: number, m: any) => t + m[k], 0);
  const revenue = ytd ? sum("revenue") : Number(kpis?.revenue ?? 0);
  const expense = ytd ? sum("expense") : Number(kpis?.expense ?? 0);
  const netIncome = ytd ? sum("net_income") : Number(kpis?.net_income ?? 0);
  const margin = revenue > 0 ? (netIncome / revenue) * 100 : 0;
  const expenseRatio = revenue > 0 ? (expense / revenue) * 100 : 0;
  // Estimated PAT (assume 25% effective tax)
  const patEst = netIncome > 0 ? netIncome * 0.75 : netIncome;
  const monthLabel = periodToday?.period_label ?? "—";
  const periodLabel = ytd && ytdMonths.length > 1 ? `YTD ${ytdMonths[0].period_label.split(" ")[0]}–${monthLabel}` : monthLabel;

  // Revenue by state for the mini spark-map (company view only)
  let stateValues: Record<string, number> = {};
  if (!scopeBU) {
    try {
      const sd = await loadSalesData(supabase, orgId);
      const st = rollup(sd.rows, (r) => r.state, (s) => s);
      stateValues = Object.fromEntries(st.map((s) => [s.key, s.revenue]));
    } catch {
      /* policy book not available */
    }
  }

  const hasMap = Object.keys(stateValues).length > 0;

  // Aria highlights — grounded "what changed & why"
  const insights: Insight[] = [];
  if (["owner", "cfo", "finance"].includes(role) && !scopeBU) {
    const { count } = await supabase.from("dept_cost_sheets").select("department", { count: "exact", head: true }).eq("org_id", orgId).eq("status", "hod_approved");
    if (count) insights.push({ tone: "warn", icon: "🧾", text: `${count} department cost${count === 1 ? "" : "s"} waiting for CFO approval`, href: "/department-costs" });
  }
  if (["owner", "cfo", "ceo", "finance"].includes(role) && !scopeBU) {
    const late = await countLate(supabase, orgId);
    if (late) insights.push({ tone: "warn", icon: "⏰", text: `${late} department cost${late === 1 ? " is" : "s are"} past the due date`, href: "/department-costs" });
  }
  if (revenue > 0) {
    if (isCompanyView && best) {
      insights.push({ tone: "good", icon: "🚀", text: `${best.bu_name} leads at ${Number(best.rev_attainment_pct).toFixed(0)}% of AOP in ${monthLabel}`, href: "/vertical" });
    }
    if (isCompanyView && last) {
      insights.push({ tone: "warn", icon: "⚠️", text: `${last.bu_name} behind at ${Number(last.rev_attainment_pct).toFixed(0)}% of AOP in ${monthLabel}`, href: "/vertical" });
    }
    insights.push({ tone: expenseRatio > 65 ? "warn" : "good", icon: "💸", text: `Expense ratio ${expenseRatio.toFixed(0)}% (target < 65%)`, href: "/cost-control" });
    if (kpis?.je_count_draft > 0) insights.push({ tone: "warn", icon: "📝", text: `${kpis.je_count_draft} draft entries pending`, href: "/journal-entries" });
  }

  return (
    <>
      {bhLocked && bhRow && (
        <BhTargetPopup row={bhRow} name={scopeBU!.name} period={periodToday?.period_label ?? "this period"} />
      )}

      {bhLocked && (
        <div className="mb-4 rounded-xl border border-navy/15 bg-navy-50/50 px-4 py-2.5 flex items-center gap-2 text-[12.5px]">
          <span className="text-[15px]">🎯</span>
          <span className="text-ink-muted">
            You&apos;re viewing <b className="text-navy">{scopeBU!.name}</b> — your vertical only. Company-wide
            figures are visible to CFO / CEO / Admin.
          </span>
        </div>
      )}

      {!bhLocked && scopeBU && (
        <div className="mb-4 rounded-xl border border-gold/30 bg-gold/10 px-4 py-2.5 flex items-center gap-2 text-[12.5px]">
          <span className="text-[15px]">🔎</span>
          <span className="text-ink-muted">
            Drilled into <b className="text-navy">{scopeBU.name}</b>. Switch the <b>View</b> back to
            “Company — Consolidated” for company-wide figures.
          </span>
        </div>
      )}

      <DashboardControls
        period={ytd ? "ytd" : "ftm"}
        monthLabel={monthLabel}
        verticals={bhLocked ? ((verticalsList as any[]) ?? []).filter((v) => v.id === scopeBU!.id) : (verticalsList as any[]) ?? []}
        companies={(companiesList as any[]) ?? []}
        lockVertical={bhLocked}
        selectedVertical={scopeBU?.id ?? ""}
      />

      <BentoHero
        orgName={org.name}
        periodLabel={periodLabel}
        userName={displayName}
        jeCount={kpis?.je_count_posted ?? 0}
        revenueInr={revenue}
        ebitdaInr={netIncome}
        patInr={patEst}
        marginPct={margin}
        revenueSeries={ytdMonths.map((m: any) => m.revenue)}
      />

      <InsightStrip items={insights} />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
        <Card className="lg:col-span-2">
          <CardHeader title="Revenue & Expense Trend" />
          <CardBody>
            <MonthlyPLChart data={ytdMonths} />
          </CardBody>
        </Card>
        <SegmentMix rows={productMix} title={scopeBU ? "My Product Mix" : "Product Mix"} />
      </div>

      <div className={`grid grid-cols-1 ${hasMap ? "lg:grid-cols-3" : ""} gap-4`}>
        <div className={hasMap ? "lg:col-span-2" : ""}>
          <AIInsightsCard
            page="dashboard"
            density="wide"
            context={{
              org: org.name,
              period: periodLabel,
              revenue_inr: revenue,
              expense_inr: expense,
              ebitda_inr: netIncome,
              ebitda_margin_pct: margin,
              expense_ratio_pct: expenseRatio,
              pat_est_inr: patEst,
              je_posted: kpis?.je_count_posted ?? 0,
              je_draft: kpis?.je_count_draft ?? 0,
              currency: "INR",
              note: "Insurance broker MIS — compare to Indian insurance broking peers (25–32% EBITDA, 70% expense ratio, 22% salary-to-revenue).",
            }}
          />
        </div>
        {hasMap && (
          <Card hover>
            <CardHeader title="Sales by State" />
            <CardBody>
              <MiniIndiaSpark values={stateValues} />
            </CardBody>
          </Card>
        )}
      </div>

      {isCompanyView && scorecard.length > 0 && (
        <div className="mt-4">
          <VerticalHeatmap rows={scorecard} />
        </div>
      )}
    </>
  );
}
