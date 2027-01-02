import { redirect } from "next/navigation";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import AopBuilderClient, { type ProductOpt } from "@/components/aop/aop-builder-client";
import CostPlannerClient, { type CostLine } from "@/components/aop/cost-planner-client";
import AopSubmitBar, { type SubmissionStatus } from "@/components/aop/aop-submit-bar";
import VerticalSwitcher from "@/components/aop/vertical-switcher";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import { ownVertical, type OwnVertical } from "@/lib/own-vertical";
import NoVertical from "@/components/ui/no-vertical";
import { AOP_CONV_THRESHOLD, committedBrokerage, isCommitted, lineBrokerage, paperImpact } from "@/lib/aop/economics";
import { growthOn, loadBase } from "@/lib/aop/base";
import { loadBook, OTHERS } from "@/lib/aop/book";
import { carryForward, FROM_LIST, lineKey, renewable, tellApart, type PlanLine } from "@/lib/aop/plan-line";
import { isFee, isOwn, loadPlanCosts, sumCost } from "@/lib/aop/plan-costs";
import { IN_REVIEW } from "@/lib/aop/status";
import { teamOf } from "@/lib/aop/managing-directors";
import { loadTargets } from "@/lib/aop/targets";
import { aopLocked, planYear, yearBeside } from "@/lib/aop/plan-year";
import { loadFees } from "@/lib/pl/fees";
import { PLATFORM, unitLabel } from "@/lib/scope";

export const dynamic = "force-dynamic";

export default async function AopBuilderPage({ searchParams }: { searchParams?: { bu?: string } }) {
  const user = await requireUser(), supabase = createClient();
  const { data: member, error: unread } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (unread) throw unread;
  if (!member) return null;
  const orgId = (member as any).org_id as string, role = ((member as any).role as string).toLowerCase();

  // Business Heads enter their own vertical, and the owner may enter any. Everyone else reads.
  const canEdit = role === "bh" || role === "owner";
  let bu: OwnVertical | null, all: OwnVertical[] = [];
  if (role === "bh") {
    bu = await ownVertical(supabase, orgId, user.id);
    if (!bu && (await teamOf(supabase, orgId, user.id))) redirect("/md-review"); // their directors build the AOP
    if (!bu) return <NoVertical />;
  } else {
    const { data, error } = await supabase.from("business_units").select("id, code, name").eq("org_id", orgId).eq("is_active", true).order("code");
    if (error) throw error;
    all = (data as OwnVertical[]) ?? [];
    bu = all.find((v) => v.id === searchParams?.bu) ?? all[0] ?? null;
  }
  if (!bu) return <PageHeader title="AOP Builder" subtitle="No verticals have been added yet." />;
  const unit = bu.id, { fy: planFy, basis: thisFy } = await planYear(supabase, orgId);

  const [productsQ, saved, costs, overheadQ, subQ, cycleQ, base, targets, pays, locked] = await Promise.all([
    supabase.from("product_lines").select("id, code, name, default_brokerage_pct").eq("org_id", orgId).order("code"),
    fetchAll<any>((a, b) => supabase.from("aop_plan_lines").select("id, client_id, product_line_id, planned_premium, brokerage_pct, irdai_pct, conversion_pct, basis, last_year_premium, ytd_actual, est_dec, est_jan, est_feb, est_mar, clients(name)").eq("org_id", orgId).eq("business_unit_id", unit).eq("fiscal_year", planFy).order("id").range(a, b)),
    loadPlanCosts(supabase, orgId, planFy, unit, role !== "bh"),
    supabase.from("aop_overhead_status").select("frozen").eq("org_id", orgId).eq("fiscal_year", planFy).maybeSingle(),
    supabase.from("aop_submissions").select("*").eq("org_id", orgId).eq("business_unit_id", unit).eq("fiscal_year", planFy).maybeSingle(),
    supabase.from("aop_cycles").select("due_on").eq("org_id", orgId).eq("fiscal_year", planFy).eq("active", true).maybeSingle(),
    loadBase(supabase, orgId, unit, thisFy),
    loadTargets(supabase, orgId, planFy),
    loadFees(supabase, orgId),
    aopLocked(supabase, orgId, planFy),
  ]);
  for (const q of [productsQ, overheadQ, subQ, cycleQ]) if (q.error) throw q.error;
  const canEnter = canEdit && !locked;
  const products: ProductOpt[] = ((productsQ.data as any[]) ?? []).map((p) => ({ id: p.id, code: p.code, name: p.name, brokerage_pct: Number(p.default_brokerage_pct) || 0 }));
  const code = new Map(products.map((p) => [p.id, p.code])), rate = new Map(products.map((p) => [p.id, p.brokerage_pct])), n = (v: unknown) => Number(v) || 0;

  // This year's business from the policy list. It is the first draft of the plan, and stays beside it once the plan is saved.
  const carried = (await loadBook(supabase, orgId, unit, thisFy, products.find((p) => p.code === "MISC"))).map((b) => carryForward(b, rate.get(b.product_line_id)));
  const listed = new Map(carried.map((l) => [lineKey(l), l]));
  const plan = saved.map((s): PlanLine => {
    const had = listed.get(lineKey(s));
    const l: PlanLine = {
      client_id: s.client_id, client: s.clients?.name ?? (s.client_id ? "Client not named" : OTHERS), product_line_id: s.product_line_id, product: code.get(s.product_line_id) ?? "", basis: s.basis === "new" ? "new" : "renewal",
      last_year_premium: n(s.last_year_premium), ytd_actual: n(s.ytd_actual), est_dec: n(s.est_dec), est_jan: n(s.est_jan), est_feb: n(s.est_feb), est_mar: n(s.est_mar),
      planned_premium: n(s.planned_premium), brokerage_pct: n(s.brokerage_pct), irdai_pct: n(s.irdai_pct), conversion_pct: n(s.conversion_pct),
    };
    if (had) { for (const k of FROM_LIST) l[k] = had[k]; l.listed = true; l.lost = had.lost; l.clients = had.clients; }
    return l;
  });
  plan.sort((a, b) => Number(a.client_id === null) - Number(b.client_id === null) || lineBrokerage(b) - lineBrokerage(a) || a.client.localeCompare(b.client));

  // Once a plan is saved, a client left out of it is offered and never added by itself. One that is
  // inside a saved "Other clients" line is not offered, as it would count twice.
  const has = new Set(plan.map(lineKey)), grouped = new Set(plan.filter((l) => l.client_id === null).map((l) => l.product_line_id));
  const start = plan.length || !canEnter ? plan : carried.filter((l) => renewable(l) > 0), began = new Set(start.map(lineKey));
  const rest = !canEnter ? [] : carried.filter((l) => !began.has(lineKey(l)) && !has.has(lineKey(l)) && !(plan.length > 0 && grouped.has(l.product_line_id)));
  const shown = tellApart([...start, ...rest]), lines = shown.slice(0, start.length), spare = shown.slice(start.length);

  const committed = lines.reduce((t, l) => t + committedBrokerage(l), 0), paper = lines.reduce((t, l) => t + (isCommitted(l) ? paperImpact(l) : 0), 0);
  // Retail pays distribution fees on its brokerage, by the rate or as its cost plan says. Until a plan is saved, that is the brokerage of the first draft.
  const byRate = sumCost(costs, (c) => c.category === "fees") || (pays.units.has(unit) ? (committed * (pays.rate(planFy) ?? 0)) / 100 : 0), fees = sumCost(costs, (c) => isFee(c) && c.category !== "fees") || byRate;
  const deptCosts = costs.filter((c) => c.dept), team = costs.find((c) => c.pay === "direct");
  const costLines: CostLine[] = costs.filter((c) => !c.dept && !c.pay && (c.category === "hiring" || c.category === "direct")).map((c) => {
    // Older rows hold only the total CTC, which is shown as fixed so that nothing is lost.
    const fixed = c.ctc_fixed || c.ctc_variable ? c.ctc_fixed : c.ctc_annual;
    return { category: c.category as CostLine["category"], label: c.label, headcount: c.headcount, ctc_fixed: fixed, ctc_variable: c.ctc_variable, ctc_annual: fixed + c.ctc_variable, start_month: c.start_month ?? 1, amount: c.amount };
  });
  // Mid office and support stay with Finance until they are frozen.
  const frozen = locked || !!(overheadQ.data as any)?.frozen, seen = frozen || role !== "bh";
  const midOffice = seen ? sumCost(costs, (c) => c.category === "mid_office") : 0, support = seen ? sumCost(costs, (c) => c.category === "back_office") : 0;

  const sub = subQ.data as any, status = (sub?.status ?? "draft") as SubmissionStatus, inReview = IN_REVIEW.includes(status), canType = canEnter && !inReview;
  const ownCost = sumCost(costs, isOwn), growth = growthOn(committed, base.of(unit).revenue), lakh = (v: number) => +(v / 1e5).toFixed(1);
  const aiContext = {
    org: PLATFORM, vertical: unitLabel(bu), plan_fy: planFy, basis_fy: thisFy,
    committed_brokerage_lakh: lakh(committed), planned_premium_lakh: lakh(lines.reduce((t, l) => t + l.planned_premium, 0)), pipeline_brokerage_lakh: lakh(lines.reduce((t, l) => t + (isCommitted(l) ? 0 : lineBrokerage(l)), 0)),
    consultation_paper_impact_lakh: lakh(paper), latest_estimate_revenue_lakh: lakh(base.of(unit).revenue), growth_on_latest_estimate_pct: growth === null ? null : +growth.toFixed(1), revenue_target_lakh: targets.of(unit) === null ? null : lakh(targets.of(unit)!),
    client_lines: lines.length, new_business_lines: lines.filter((l) => l.basis === "new").length, renewal_lines: lines.filter((l) => l.basis === "renewal").length,
    ...(fees > 0 && { distribution_fees_lakh: lakh(fees) }), my_cost_lakh: lakh(ownCost), payroll_of_present_team_lakh: lakh(team?.amount ?? 0), direct_cost_from_departments_lakh: lakh(sumCost(deptCosts)), overhead_frozen: frozen, conversion_threshold_pct: AOP_CONV_THRESHOLD,
  };

  return (
    <>
      <PageHeader title="AOP Builder" subtitle={`${unitLabel(bu)}, ${planFy} AOP. Starts from this year's business in the policy list`} />
      {all.length > 0 && <VerticalSwitcher verticals={all} current={unit} canEdit={canEdit} />}
      <AopSubmitBar
        key={`bar-${unit}`} fiscalYear={planFy} basisYear={thisFy} businessUnitId={unit} status={status} closed={locked} canSubmit={canEdit} hasPlan={plan.length > 0}
        due={(cycleQ.data as any)?.due_on ?? null} note={sub?.decision_note ?? null} target={targets.of(unit)} gapNote={sub?.gap_note ?? null} brokerage={committed} base={base.of(unit).revenue}
        fees={fees} ownCost={ownCost} overhead={seen && (frozen || status === "finance_updated" || status === "approved") ? midOffice + support : null}
      />
      <AopBuilderClient
        key={`plan-${unit}-${canType}`} years={[yearBeside(planFy, -2), thisFy, planFy]} verticalName={unitLabel(bu)} businessUnitId={unit} initialLines={lines} spare={spare}
        products={products} base={base.of(unit).revenue} canEdit={canType} firstDraft={!plan.length}
      />
      <div className="mt-8">
        <h2 className="mb-1 font-serif text-[18px] font-semibold text-ink">Cost Plan and AOP P&amp;L</h2>
        <p className="mb-3 text-[12.5px] text-ink-muted">
          {canEnter
            ? "Enter your vertical's new hiring and direct costs. Payroll of the present team, and costs that departments mark direct to your vertical, are added for you. The P&L uses the client plan as last saved."
            : "New hiring and direct costs entered by the Business Head, with the payroll Finance enters and the costs that departments mark direct to this vertical."}
        </p>
        <CostPlannerClient
          key={`cost-${unit}-${canType}`} fiscalYear={planFy} businessUnitId={unit} verticalName={unitLabel(bu)} committedBrokerage={committed} paperImpact={paper} feesByRate={byRate} deptCosts={deptCosts} team={team && { fixed: team.ctc_fixed, variable: team.ctc_variable }}
          midOffice={midOffice} support={support} overheadFrozen={frozen} initialLines={costLines} canEdit={canType}
        />
      </div>
      <div className="mt-6"><AIInsightsCard page="aop-builder" density="wide" context={aiContext} /></div>
    </>
  );
}
