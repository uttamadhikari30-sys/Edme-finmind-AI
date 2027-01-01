import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import EmptyState from "@/components/ui/empty-state";
import DirectCostClient, { type OverheadLine, type VerticalCost } from "@/components/aop/direct-cost-client";
import { EMPTY_DETAIL, fetchAopDetails } from "@/lib/aop-details";
import { isOverhead } from "@/lib/aop/plan-costs";
import { planYear } from "@/lib/aop/plan-year";
import { rowsOf } from "@/lib/supabase/rows";

export const dynamic = "force-dynamic";

export default async function AopCostsPage() {
  const user = await requireUser(), supabase = createClient();
  const { data: member, error: unread } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (unread) throw unread;
  if (!member) return null;
  const orgId = (member as any).org_id as string, role = ((member as any).role as string).toLowerCase();
  if (role === "bh") redirect("/dashboard"); // Finance enters this cost; a Business Head sees it once it is frozen
  const { fy: planFy } = await planYear(supabase, orgId);

  const [units, subs, ver, held, details] = await Promise.all([
    supabase.from("business_units").select("id, name").eq("org_id", orgId).eq("is_active", true).order("code"),
    supabase.from("aop_submissions").select("business_unit_id, status").eq("org_id", orgId).eq("fiscal_year", planFy),
    supabase.from("aop_versions").select("status").eq("org_id", orgId).eq("fiscal_year", planFy).maybeSingle(),
    supabase.from("aop_overhead_status").select("frozen").eq("org_id", orgId).eq("fiscal_year", planFy).maybeSingle(),
    fetchAopDetails(supabase, orgId, planFy),
  ]);
  for (const q of [ver, held]) if (q.error) throw q.error;
  const status = new Map(rowsOf(subs).map((s: any) => [s.business_unit_id, s.status as string]));
  const verticals = rowsOf(units).map((b: any): VerticalCost => {
    const d = details[b.id] ?? EMPTY_DETAIL, part = (category: string, pay: boolean) => d.costs.reduce((t, c) => t + (c.shared && c.category === category && !!c.pay === pay ? c.amount : 0), 0), shared = (pay: boolean) => ({ mid_office: part("mid_office", pay), back_office: part("back_office", pay) });
    return {
      id: b.id, name: b.name, status: status.get(b.id) ?? "not_submitted", brokerage: d.brokerage, ownCost: d.ownCost, shared: shared(false), payroll: shared(true),
      lines: d.costs.filter((c) => isOverhead(c) && !c.shared).map((c): OverheadLine => ({ category: c.category as OverheadLine["category"], label: c.label, amount: c.amount })),
    };
  });

  return (
    <>
      <PageHeader title="Cost Planner" subtitle={`Mid office and support cost of each vertical for the ${planFy} AOP. Freezing it shows every Business Head the full P&L`} />
      {verticals.length === 0 ? <EmptyState title="No active verticals" body="Add the business verticals first." cta={{ label: "Open Business Verticals", href: "/business-units" }} /> : (
        <DirectCostClient fiscalYear={planFy} verticals={verticals} frozen={!!(held.data as any)?.frozen} locked={["frozen", "approved"].includes((ver.data as any)?.status)} canEdit={["owner", "cfo", "ceo", "finance"].includes(role)} />
      )}
    </>
  );
}
