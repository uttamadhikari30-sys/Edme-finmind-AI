import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import AopTargetsClient, { type TargetRow } from "@/components/aop/aop-targets-client";
import { loadAopSummary } from "@/lib/aop/summary";
import { loadKeep, loadTargets, spread } from "@/lib/aop/targets";
import { planYear } from "@/lib/aop/plan-year";
import { PLAN_GROWTH } from "@/lib/pl/head-data";
import { SETUP_028 } from "@/lib/setup";

export const dynamic = "force-dynamic";

/** The steps an amount of this size is best given in: ₹1 lakh for a company of crores. */
const stepFor = (v: number) => (v >= 1e8 ? 1e5 : v >= 1e6 ? 1e4 : 1);

export default async function AopTargetsPage() {
  const user = await requireUser(), supabase = createClient();
  const { data: member, error: unread } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (unread) throw unread;
  if (!member) return null;
  const orgId = (member as any).org_id as string, role = ((member as any).role as string).toLowerCase();
  if (role === "bh" || !SETUP_028) redirect("/dashboard");

  const { fy: planFy, basis: basisFy } = await planYear(supabase, orgId);
  const [summary, targets, keep] = await Promise.all([loadAopSummary(supabase, orgId, planFy), loadTargets(supabase, orgId, planFy), loadKeep(supabase, orgId)]);
  const { header, saved } = targets, { estimate } = summary;
  // Until a target is saved, the page proposes one: the growth used wherever next year is estimated, at this year's margin.
  const step = stepFor(estimate.revenue), round = (v: number) => Math.round(v / step) * step, wanted = round(estimate.revenue * PLAN_GROWTH);
  const proposal = spread(wanted, summary.rows.map((r) => r.base), step);
  const rows = summary.rows.map((r, i): TargetRow => ({ id: r.id, code: r.code, name: r.name, base: r.base, plan: r.revenue, status: r.status, keep: keep.get(r.id) ?? null, target: header ? saved.get(r.id) ?? 0 : proposal[i] }));

  return (
    <>
      <PageHeader title="AOP Targets" subtitle={`${planFy}. The company target, and what each vertical is asked to plan for`} />
      <AopTargetsClient
        key={`${planFy}-${header?.version ?? 0}`} fiscalYear={planFy} basisYear={basisFy} rows={rows} estimate={estimate} step={step} header={header}
        start={header ? { revenue: header.revenue, ebitda: header.ebitda } : { revenue: wanted, ebitda: round((estimate.revenue - estimate.cost) * PLAN_GROWTH) }}
        planProfit={summary.total.profit} uncosted={summary.total.uncosted} canEdit={["owner", "cfo", "ceo"].includes(role)} locked={summary.version !== "draft"}
      />
    </>
  );
}
