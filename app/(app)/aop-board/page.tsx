import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import { Card, CardBody } from "@/components/ui/card";
import FreezeControl from "@/components/aop/freeze-control";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import AopBoardTable from "@/components/aop/aop-board-table";
import Money from "@/components/ui/money";
import Stat, { Stats } from "@/components/ui/stat";
import { monthNote } from "@/lib/aop/months";
import { planYear } from "@/lib/aop/plan-year";
import AopByMonth from "@/components/aop/aop-by-month";
import { loadPhased } from "@/lib/aop/phased";
import { beforeCost } from "@/lib/aop/status";
import { loadAopSummary } from "@/lib/aop/summary";
import { dayLabel, istDate } from "@/lib/dept-costs/timeline";
import { unitLabel } from "@/lib/scope";

export const dynamic = "force-dynamic";

const L = (v: number | string) => <Money v={v} />;
const VERSION = { draft: "Open for entry", frozen: "Frozen", approved: "Approved by the Board" };

export default async function AopBoardPage() {
  await requireUser();
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: member, error: unread } = (await supabase.from("org_members").select("org_id, role").eq("user_id", user?.id ?? "").limit(1).maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (unread) throw unread;
  if (!member) return null;
  const role = (member.role || "").toLowerCase();
  if (role === "bh") redirect("/dashboard");
  const isBoard = ["owner", "cfo", "ceo"].includes(role), { fy: planFy, basis: basisFy } = await planYear(supabase, member.org_id);

  const [{ rows, details, version, total, target }, months, inMis] = await Promise.all([
    loadAopSummary(supabase, member.org_id, planFy),
    loadPhased(supabase, member.org_id, planFy),
    supabase.from("budgets").select("source, loaded_name, loaded_at").eq("org_id", member.org_id).eq("fiscal_year", planFy).order("created_at", { ascending: false }).limit(1),
  ]);
  if (inMis.error) throw inMis.error;
  const written = (inMis.data as any[])?.find((b) => b.source === "aop") as { loaded_at: string; loaded_name: string | null } | undefined;
  const approved = rows.filter((r) => r.status === "approved").length;

  return (
    <>
      <PageHeader title="Board Review" subtitle={`${planFy} · Company-wide Annual Operating Plan, freeze and Board sign-off`} />

      <Card className="mb-4">
        <CardBody className="py-4">
          {isBoard ? (
            <FreezeControl fiscalYear={planFy} status={version} approved={approved} verticals={rows.length} />
          ) : (
            <div className="text-[12.5px] text-ink-muted">
              Status: <span className="font-semibold text-ink">{VERSION[version]}</span>. The CFO, CEO or Owner freezes and approves the plan.
            </div>
          )}
          {version !== "draft" && <p className="mt-2 text-[12.5px] text-ink-muted">The AOP is locked. Business Heads and Finance cannot make entries until it is reopened.</p>}
          {written && <p className="mt-1 text-[12.5px] text-ink-muted">MIS compares actuals with the AOP approved on {dayLabel(istDate(new Date(written.loaded_at)))}{written.loaded_name ? ` by ${written.loaded_name}` : ""}.{version !== "approved" && " Changes made since then reach MIS when it is approved again."}</p>}
        </CardBody>
      </Card>

      <Stats className="mb-4">
        <Stat label="Committed Brokerage" value={L(total.revenue)} sub={target ? <>Target {L(target.revenue)}</> : undefined} />
        <Stat label="Total Cost" value={L(total.cost)} sub={total.fees > 0 ? <>With distribution fees of {L(total.fees)}</> : undefined} />
        <Stat label="EBITDA" value={L(total.profit)} sub={<>{total.margin.toFixed(1)}% margin{target && <>. Target {L(target.ebitda)}</>}{total.uncosted > 0 && <span className="block">{beforeCost(total.uncosted)}</span>}</>} />
        <Stat label={`Growth on ${basisFy}`} value={total.growth == null ? "—" : `${total.growth >= 0 ? "+" : ""}${total.growth.toFixed(1)}%`} tone={total.growth == null ? undefined : total.growth >= 0 ? "green" : "red"} sub="on this year's Latest Estimate" />
        <Stat label="Plans approved" value={`${approved}/${rows.length}`} sub={`${total.planned} with a plan so far`} />
      </Stats>

      <AopBoardTable fiscalYear={planFy} basisYear={basisFy} rows={rows} details={details} total={total} />
      {total.planned > 0 && <AopByMonth units={months.units} note={`${monthNote(basisFy, months.split)} These are the figures MIS compares actuals with once the ${planFy} AOP is approved.`} />}

      <div className="mt-4">
        <AIInsightsCard
          page="budget-aop"
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            plan_fy: planFy,
            status: version,
            committed_brokerage_lakh: +(total.revenue / 1e5).toFixed(1),
            total_cost_lakh: +(total.cost / 1e5).toFixed(1),
            ...(total.fees > 0 && { distribution_fees_in_cost_lakh: +(total.fees / 1e5).toFixed(1) }),
            ebitda_lakh: +(total.profit / 1e5).toFixed(1),
            ebitda_margin_pct: +total.margin.toFixed(1),
            ...(target && { revenue_target_lakh: +(target.revenue / 1e5).toFixed(1), ebitda_target_lakh: +(target.ebitda / 1e5).toFixed(1) }),
            growth_on_latest_estimate_pct: total.growth == null ? null : +total.growth.toFixed(1),
            verticals: rows.length,
            verticals_approved: approved,
            top_vertical: [...rows].sort((a, b) => b.revenue - a.revenue).slice(0, 1).map(unitLabel)[0] ?? "—",
          }}
        />
      </div>
    </>
  );
}
