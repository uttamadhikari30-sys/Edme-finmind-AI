import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import VerticalMatrixClient from "@/components/vertical/vertical-matrix-client";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import BehindTargetAdvisor from "@/components/ai/behind-target-advisor";
import { ownVertical } from "@/lib/own-vertical";
import NoMonthYet from "@/components/ui/no-month-yet";
import NoVertical from "@/components/ui/no-vertical";
import { loadPerformance } from "@/lib/performance";
import { rowsOf } from "@/lib/supabase/rows";
import { unassigned } from "@/lib/unassigned";
import { loadTiers } from "@/lib/vpb/tiers";

export const dynamic = "force-dynamic";

export default async function VerticalPage() {
  await requireUser();
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: membership, error } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user?.id ?? "")
    .limit(1)
    .maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (error) throw error;
  if (!membership) return null;
  const orgId = membership.org_id;
  const role = membership.role;

  let scopeBuId: string | null = null;
  if (role === "bh" && user) {
    const mine = await ownVertical(supabase, orgId, user.id);
    if (!mine) return <NoVertical />;
    scopeBuId = mine.id;
  }

  const [unitsQ, { data: members }, companiesQ, perf, tiers] = await Promise.all([
    supabase
      .from("business_units")
      .select("id, code, name, manager_user_id, company_id")
      .eq("org_id", orgId)
      .order("code"),
    supabase
      .from("v_org_members_with_email")
      .select("user_id, full_name, email, role"),
    supabase
      .from("companies")
      .select("id, name, short_code, is_active, sort_order")
      .eq("org_id", orgId)
      .eq("is_active", true)
      .order("sort_order"),
    loadPerformance(supabase, orgId),
    loadTiers(supabase, orgId),
  ]);

  if (!perf.months) return <NoMonthYet title="Vertical Performance" subtitle={`Revenue, EBITDA and variable pay, ${perf.fy}`} body="Performance is measured on the months that have their revenue and cost posted." />;

  const verticals = rowsOf(unitsQ).map((b) => {
    const manager = (members ?? []).find((m: any) => m.user_id === b.manager_user_id);
    return {
      id: b.id,
      code: b.code,
      name: b.name,
      company_id: b.company_id ?? null,
      headName: manager?.full_name ?? `${b.name} Lead`,
      ...perf.of(b.id),
    };
  });

  const shownVerticals = scopeBuId ? verticals.filter((v) => v.id === scopeBuId) : verticals;

  return (
    <>
      <PageHeader
        title="Vertical Performance"
        subtitle={
          scopeBuId
            ? "Revenue, EBITDA and variable pay of your vertical"
            : "Revenue, EBITDA and variable pay by Business Head"
        }
      />
      <VerticalMatrixClient
        verticals={shownVerticals}
        rest={scopeBuId ? null : unassigned(perf, verticals.map((v) => v.id))}
        companies={rowsOf(companiesQ)}
        tiers={tiers}
        currentPeriodLabel={perf.label}
      />

      {/* Behind-target strategy advisor — flags shortfalls vs AOP and shows how to recover */}
      <div className="mt-4">
        <BehindTargetAdvisor
          verticals={shownVerticals.map((v) => ({ code: v.code, name: v.name, revenue: v.revenue, revAOP: v.revAOP, fyAOP: v.fyRevAOP }))}
          period={perf.label}
          monthsElapsed={perf.months}
          scoped={!!scopeBuId}
        />
      </div>

      <div className="mt-4">
        <AIInsightsCard
          page="vertical"
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            period: `${perf.label}, actual and AOP for the same months`,
            vertical_count: shownVerticals.length,
            verticals_summary: [...shownVerticals]
              .sort((a, b) => b.revenue - a.revenue)
              .slice(0, 5)
              .map((v) => ({
                code: v.code,
                name: v.name,
                rev_inr: v.revenue,
                expense_inr: v.expense,
                rev_aop_inr: v.revAOP,
                achievement_pct: v.revAOP > 0 ? (v.revenue / v.revAOP) * 100 : null,
              })),
            note: "Actual and AOP cover the same months. Comment on the dependence on the largest verticals, and on those furthest from their AOP.",
          }}
        />
      </div>
    </>
  );
}
