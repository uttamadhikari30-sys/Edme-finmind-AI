import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import MdReviewClient, { type Team } from "@/components/aop/md-review-client";
import { fetchAopDetails } from "@/lib/aop-details";
import { loadReporting } from "@/lib/aop/managing-directors";
import { loadTargets } from "@/lib/aop/targets";
import { growthOn, loadBase } from "@/lib/aop/base";
import { planYear, yearBeside } from "@/lib/aop/plan-year";

export const dynamic = "force-dynamic";

export default async function MdReviewPage() {
  const user = await requireUser(), supabase = createClient();
  const { data: m, error: unread } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (unread) throw unread;
  if (!m) return null;
  const orgId = (m as any).org_id as string, role = (m as any).role as string, { fy: PLAN_FY } = await planYear(supabase, orgId);

  const [reporting, details, subs, targets, base] = await Promise.all([
    loadReporting(supabase, orgId),
    fetchAopDetails(supabase, orgId, PLAN_FY),
    supabase.from("aop_submissions").select("*").eq("org_id", orgId).eq("fiscal_year", PLAN_FY),
    loadTargets(supabase, orgId, PLAN_FY),
    loadBase(supabase, orgId, undefined, yearBeside(PLAN_FY, -1)),
  ]);
  if (subs.error) throw subs.error;
  const me = reporting.mds.find((d) => d.user_id === user.id);
  // A Business Head only has this page when directors report to them.
  if (role === "bh" && !me) redirect("/dashboard");

  const teams: Team[] = reporting.mds.filter((d) => role !== "bh" || d.id === me!.id).map((d) => ({
    id: d.id, name: d.name,
    canDecide: d.id === me?.id || role === "owner", forThem: d.id !== me?.id,
    units: reporting.units.filter((u) => u.md === d.id).map((u) => {
      const s = (subs.data as any[])?.find((x) => x.business_unit_id === u.id), planned = details[u.id]?.brokerage ?? 0;
      // A Managing Director cannot read this year's ledger of their directors: for them it is the growth saved with the submission.
      const growth = (planned > 0 ? growthOn(planned, base.of(u.id).revenue) : null) ?? (s ? Number(s.growth_pct) || 0 : null);
      return { id: u.id, name: u.name, status: s?.status ?? "not_submitted", note: s?.decision_note ?? null, growth, target: targets.of(u.id), gapNote: s?.gap_note ?? null, branches: reporting.branches.filter((b) => b.unit === u.id).map((b) => b.name), detail: details[u.id] ?? null };
    }),
  }));
  const loose = role === "bh" ? [] : reporting.units.filter((u) => !u.md).map((u) => u.name);

  return (
    <>
      <PageHeader title="Managing Director P&L" subtitle={`${PLAN_FY} AOP. Each director's plan, and the combined P&L of the plans their Managing Director has approved`} />
      <MdReviewClient fiscalYear={PLAN_FY} teams={teams} loose={loose} canMap={["owner", "cfo"].includes(role)} ready={reporting.ready} />
    </>
  );
}
