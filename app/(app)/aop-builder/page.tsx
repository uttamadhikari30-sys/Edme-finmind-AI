import { fetchAll } from "@/lib/supabase/fetch-all";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import AopBuilderClient, { type PlanLine } from "@/components/aop/aop-builder-client";
import CostPlannerClient, { type CostLine } from "@/components/aop/cost-planner-client";
import AopSubmitBar, { type SubmissionStatus } from "@/components/aop/aop-submit-bar";
import VerticalSwitcher from "@/components/aop/vertical-switcher";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import { ownVertical } from "@/lib/own-vertical";
import NoVertical from "@/components/ui/no-vertical";
import { AOP_CONV_THRESHOLD, committedBrokerage, isCommitted, lineBrokerage, paperImpact } from "@/lib/aop/economics";
import { loadPlanCosts, sumCost } from "@/lib/aop/plan-costs";
import { paperPct } from "@/lib/aop/paper-caps";
import { IN_REVIEW } from "@/lib/aop/status";
import { fyFor } from "@/lib/dept-costs/model";

export const dynamic = "force-dynamic";

const PLAN_FY = fyFor(1);
const BASIS_FY = fyFor(0);

export default async function AopBuilderPage({
  searchParams,
}: {
  searchParams?: { bu?: string };
}) {
  await requireUser();
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: member } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user?.id ?? "")
    .limit(1)
    .single()) as { data: { org_id: string; role: string } | null };
  if (!member) return null;
  const orgId = member.org_id;
  const role = (member.role || "").toLowerCase();

  // Business Heads enter their own vertical. Everyone else sees every vertical
  // and can switch between them; only Admin (owner) may edit — the rest view.
  const canEdit = ["bh", "owner"].includes(role);

  let bu: { id: string; code: string; name: string } | null = null;
  let allVerticals: { id: string; code: string; name: string }[] = [];
  if (role === "bh" && user) {
    bu = await ownVertical(supabase, orgId, user.id);
    if (!bu) return <NoVertical />;
  } else {
    const { data } = await supabase
      .from("business_units")
      .select("id, code, name")
      .eq("org_id", orgId)
      .eq("is_active", true)
      .order("code");
    allVerticals = (data as any[]) ?? [];
    bu = allVerticals.find((v) => v.id === searchParams?.bu) ?? allVerticals[0] ?? null;
  }

  if (!bu) {
    return <PageHeader title="AOP Builder" subtitle="No vertical has been assigned to you yet." />;
  }

  // Split a 4-month lump into Dec/Jan/Feb/Mar (used as a default for carried lines).
  const splitFour = (t: number) => {
    const q = Math.round((t || 0) / 4);
    return { est_dec: q, est_jan: q, est_feb: q, est_mar: (t || 0) - 3 * q };
  };

  const { data: pols } = await supabase
    .from("policies")
    .select("client_id, product_line_id, premium, brokerage_pct, brokerage_amt, basis, clients(name), product_lines(code, name)")
    .eq("org_id", orgId)
    .eq("business_unit_id", bu.id)
    .eq("fiscal_year", BASIS_FY)
    .order("premium", { ascending: false });

  const { data: saved } = await supabase
    .from("aop_plan_lines")
    .select("client_id, product_line_id, planned_premium, brokerage_pct, conversion_pct, basis, ytd_actual, est_dec, est_jan, est_feb, est_mar, estimate_4mo, irdai_pct")
    .eq("org_id", orgId)
    .eq("business_unit_id", bu.id)
    .eq("fiscal_year", PLAN_FY);

  // Current-year run-rate defaults: 8 months (Apr..Nov) booked, 4 months (Dec..Mar)
  // still to come. The full-year estimate (ytd + 4-mo) is the real planning basis.
  const ytdDefault = (prem: number) => Math.round((prem * 8) / 12 / 1000) * 1000;

  // Master data: all product lines (for the add-client dropdown) and this
  // vertical's client names (to label saved lines that have no prior policy).
  const { data: productList } = await supabase
    .from("product_lines")
    .select("id, code, name, default_brokerage_pct")
    .eq("org_id", orgId)
    .order("code");
  const products = (productList ?? []).map((p: any) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    brokerage_pct: Number(p.default_brokerage_pct) || 0,
  }));
  const productCode = new Map<string, string>();
  products.forEach((p) => productCode.set(p.id, p.code));

  const clientRows = await fetchAll<any>((a, b) => supabase.from("clients").select("id, name").eq("org_id", orgId).eq("business_unit_id", bu.id).order("id").range(a, b));
  const clientName = new Map<string, string>();
  (clientRows ?? []).forEach((c: any) => clientName.set(c.id, c.name));

  const savedMap = new Map<string, any>();
  (saved ?? []).forEach((s: any) => savedMap.set(`${s.client_id}|${s.product_line_id}`, s));

  // Build lines from the UNION of last-year policies and saved plan lines, so
  // clients added straight into AOP Builder (no prior policy) still appear.
  // Viewers see only what the Business Head saved, never the suggested numbers.
  // Last year's book is only a starting point. Once a plan is saved, a client
  // left out of it stays out: it is offered to add back, never added silently.
  const lineMap = new Map<string, PlanLine>();
  const leftOut: PlanLine[] = [];
  (pols ?? []).forEach((p: any) => {
    const key = `${p.client_id}|${p.product_line_id}`;
    const s = savedMap.get(key);
    if (!s && !canEdit) return;
    const curBooks = Number(p.premium);
    const ytd = s ? Number(s.ytd_actual) : ytdDefault(curBooks);
    const months = s
      ? { est_dec: Number(s.est_dec) || 0, est_jan: Number(s.est_jan) || 0, est_feb: Number(s.est_feb) || 0, est_mar: Number(s.est_mar) || 0 }
      : splitFour(Math.max(0, curBooks - ytd));
    const line: PlanLine = {
      client_id: p.client_id,
      product_line_id: p.product_line_id,
      client: p.clients?.name ?? clientName.get(p.client_id) ?? "—",
      product: p.product_lines?.code ?? productCode.get(p.product_line_id) ?? "—",
      basis: p.basis === "new" ? "new" : "renewal",
      last_year_premium: curBooks,
      ytd_actual: ytd,
      ...months,
      estimate_4mo: months.est_dec + months.est_jan + months.est_feb + months.est_mar,
      planned_premium: s ? Number(s.planned_premium) : Math.round((curBooks * 1.1) / 10000) * 10000,
      brokerage_pct: s ? Number(s.brokerage_pct) : Number(p.brokerage_pct),
      irdai_pct: s ? Number(s.irdai_pct) || 0 : 0,
      conversion_pct: s ? Number(s.conversion_pct) : p.basis === "new" ? 70 : 100,
      included: true,
    };
    // Until it is saved, a line carried forward takes the consultation paper's cap.
    if (!s) line.irdai_pct = paperPct(line);
    if (s || savedMap.size === 0) lineMap.set(key, line);
    else leftOut.push(line);
  });
  (saved ?? []).forEach((s: any) => {
    const key = `${s.client_id}|${s.product_line_id}`;
    if (lineMap.has(key)) return; // already carried from a policy
    lineMap.set(key, {
      client_id: s.client_id,
      product_line_id: s.product_line_id,
      client: clientName.get(s.client_id) ?? "—",
      product: productCode.get(s.product_line_id) ?? "—",
      basis: s.basis === "new" ? "new" : "renewal",
      last_year_premium: 0,
      ytd_actual: Number(s.ytd_actual) || 0,
      est_dec: Number(s.est_dec) || 0,
      est_jan: Number(s.est_jan) || 0,
      est_feb: Number(s.est_feb) || 0,
      est_mar: Number(s.est_mar) || 0,
      estimate_4mo: Number(s.estimate_4mo) || 0,
      planned_premium: Number(s.planned_premium),
      brokerage_pct: Number(s.brokerage_pct),
      irdai_pct: Number(s.irdai_pct) || 0,
      conversion_pct: Number(s.conversion_pct),
      included: true,
    });
  });
  const lines: PlanLine[] = [...lineMap.values()];

  const committed = lines.reduce((sum, l) => sum + committedBrokerage(l), 0);

  const paper = lines.reduce((sum, l) => sum + (isCommitted(l) ? paperImpact(l) : 0), 0);

  const costs = await loadPlanCosts(supabase, orgId, PLAN_FY, bu.id);
  // Entered by a department and marked direct to this vertical: shown, not editable here.
  const deptCosts = costs.filter((c) => c.dept);

  // The BH owns hiring + direct; mid/back-office are Finance overhead (not editable here).
  const costLines: CostLine[] = costs
    .filter((c: any) => !c.dept && (c.category === "hiring" || c.category === "direct"))
    .map((c: any) => {
      const fixedRaw = Number(c.ctc_fixed) || 0;
      const variable = Number(c.ctc_variable) || 0;
      // Legacy rows have only ctc_annual — surface it as Fixed so nothing is lost.
      const fixed = fixedRaw || variable ? fixedRaw : Number(c.ctc_annual) || 0;
      return {
        category: c.category,
        label: c.label ?? "",
        headcount: Number(c.headcount) || 0,
        ctc_fixed: fixed,
        ctc_variable: variable,
        ctc_annual: fixed + variable || Number(c.ctc_annual) || 0,
        amount: Number(c.amount) || 0,
      };
    });
  const midOffice = sumCost(costs, (c) => c.category === "mid_office"), support = sumCost(costs, (c) => c.category === "back_office");

  const { data: oh } = await supabase
    .from("aop_overhead_status")
    .select("frozen")
    .eq("org_id", orgId)
    .eq("fiscal_year", PLAN_FY)
    .maybeSingle();
  const overheadFrozen = !!(oh as any)?.frozen;

  // Per-vertical submission lifecycle (submit → Finance → CEO/CFO).
  const { data: submission } = await supabase
    .from("aop_submissions")
    .select("status, stance, operating_profit, estimated_profit, overhead_cost, decision_note")
    .eq("org_id", orgId)
    .eq("business_unit_id", bu.id)
    .eq("fiscal_year", PLAN_FY)
    .maybeSingle();
  const sub = submission as any;
  const subStatus = (sub?.status ?? "draft") as SubmissionStatus;
  const canSubmit = canEdit;
  // In review or approved: the plan can be read, not typed into.
  const canType = canEdit && !IN_REVIEW.includes(subStatus);

  // ---- AI advisor context (plan summary) ---------------------------------
  const plannedPremium = lines.reduce((s, l) => s + (l.included ? l.planned_premium : 0), 0);
  const pipelineBrok = lines.reduce((s, l) => s + (isCommitted(l) ? 0 : lineBrokerage(l)), 0);
  const lyBrok = (pols ?? []).reduce((s: number, p: any) => s + (Number(p.brokerage_amt) || 0), 0);
  const growthPct = lyBrok > 0 ? ((committed - lyBrok) / lyBrok) * 100 : 0;
  const myCost = costLines.reduce((s, c) => s + c.amount, 0) + sumCost(deptCosts);
  const Lk = (v: number) => +(v / 1e5).toFixed(1);
  const aiContext = {
    org: "Edme Insurance Brokers Limited",
    vertical: bu.name,
    plan_fy: PLAN_FY,
    basis_fy: BASIS_FY,
    committed_brokerage_lakh: Lk(committed),
    planned_premium_lakh: Lk(plannedPremium),
    pipeline_brokerage_lakh: Lk(pipelineBrok),
    consultation_paper_impact_lakh: Lk(paper),
    growth_vs_last_year_pct: +growthPct.toFixed(1),
    client_lines: lines.length,
    new_business_lines: lines.filter((l) => l.basis === "new").length,
    renewal_lines: lines.filter((l) => l.basis === "renewal").length,
    my_cost_lakh: Lk(myCost),
    direct_cost_from_departments_lakh: Lk(sumCost(deptCosts)),
    overhead_frozen: overheadFrozen,
    conversion_threshold_pct: AOP_CONV_THRESHOLD,
  };

  // Submit-bar economics: live while draft, snapshot once submitted.
  const liveOperating = committed - myCost;
  const barOperating = subStatus === "draft" ? liveOperating : Number(sub?.operating_profit) || liveOperating;
  const barOverhead = Number(sub?.overhead_cost) || 0;
  const barEstimated =
    subStatus === "draft" ? liveOperating : Number(sub?.estimated_profit) || barOperating;

  return (
    <>
      <PageHeader
        title="AOP Builder"
        subtitle={`${bu.name} · Planning year (${PLAN_FY}) · carried forward from ${BASIS_FY} actuals`}
      />
      {allVerticals.length > 0 && (
        <VerticalSwitcher verticals={allVerticals} current={bu.id} canEdit={canEdit} />
      )}
      <AopSubmitBar
        key={`bar-${bu.id}`}
        fiscalYear={PLAN_FY}
        businessUnitId={bu.id}
        status={subStatus}
        stance={(sub?.stance as string) ?? null}
        operatingProfit={barOperating}
        estimatedProfit={barEstimated}
        overheadCost={barOverhead}
        decisionNote={(sub?.decision_note as string) ?? null}
        canSubmit={canSubmit}
        committedBrokerage={committed}
        priorYearBrokerage={lyBrok}
        ownCost={myCost}
        growthPct={growthPct}
      />
      <AopBuilderClient
        key={`plan-${bu.id}-${canType}`}
        leftOut={leftOut}
        priorBrokerage={lyBrok}
        fiscalYear={PLAN_FY}
        basisYear={BASIS_FY}
        verticalName={bu.name}
        initialLines={lines}
        products={products}
        canEdit={canType}
        businessUnitId={bu.id}
      />

      <div className="mt-8">
        <div className="text-[15px] font-bold text-navy mb-1">Cost Plan &amp; AOP P&amp;L</div>
        <p className="text-[11.5px] text-ink-muted mb-3">
          {canEdit
            ? "Enter your vertical's hiring and direct costs. Costs that departments mark direct to your vertical are added for you. Save the client plan above before proceeding; AOP profit is based on the last saved committed brokerage."
            : "Hiring and direct costs entered by the Business Head, with the costs that departments mark direct to this vertical."}
        </p>
        <CostPlannerClient
          key={`cost-${bu.id}-${canType}`}
          fiscalYear={PLAN_FY}
          businessUnitId={bu.id}
          verticalName={bu.name}
          committedBrokerage={committed}
          paperImpact={paper}
          deptCosts={deptCosts}
          midOffice={midOffice}
          support={support}
          overheadFrozen={overheadFrozen}
          initialLines={costLines}
          canEdit={canType}
        />
      </div>

      <div className="mt-6">
        <AIInsightsCard page="aop-builder" density="wide" title="FINMIND AOP Advisor" context={aiContext} />
      </div>
    </>
  );
}
