import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import Money from "@/components/ui/money";
import Stat, { Stats } from "@/components/ui/stat";
import { ownVertical } from "@/lib/own-vertical";
import NoVertical from "@/components/ui/no-vertical";
import UnitName from "@/components/ui/unit-name";
import { planYear } from "@/lib/aop/plan-year";
import { growthOn, loadBase } from "@/lib/aop/base";
import { committedBrokerage } from "@/lib/aop/economics";
import { loadPlanLines } from "@/lib/aop/plan-lines";
import { loadPerformance } from "@/lib/performance";
import { rowsOf } from "@/lib/supabase/rows";
import { unitLabel } from "@/lib/scope";
import { ATTAINMENT_NOTE, ATTAINMENT_PILL, ON_TRACK, attainment } from "@/lib/attainment";

export const dynamic = "force-dynamic";

const L = (v: number | string) => <Money v={v} />;
const pct = (n: number, d: number) => (d > 0 ? (n / d) * 100 : 0);
const signed = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(0)}%`;

export default async function AOPComparisonPage() {
  await requireUser();
  const supabase = createClient();

  const { data: { user } } = await supabase.auth.getUser();
  const { data: membership, error: unread } = (await supabase
    .from("org_members").select("org_id, role").eq("user_id", user?.id ?? "").limit(1).maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (unread) throw unread;
  if (!membership) return null;
  const orgId = membership.org_id;
  const role = (membership.role || "").toLowerCase(), { fy: NY_FY, basis: CY_FY } = await planYear(supabase, orgId);

  let scopeBuId: string | null = null;
  if (role === "bh" && user) {
    const mine = await ownVertical(supabase, orgId, user.id);
    if (!mine) return <NoVertical />;
    scopeBuId = mine.id;
  }

  const [bus, perf, planLines, base] = await Promise.all([
    supabase.from("business_units").select("id, code, name, is_active").eq("org_id", orgId).order("code"),
    loadPerformance(supabase, orgId, CY_FY),
    loadPlanLines(supabase, orgId, NY_FY),
    loadBase(supabase, orgId, scopeBuId ?? undefined, CY_FY),
  ]);

  const { revenue: actRevAll, expense: actExpAll, revAOP: aopRevAll, expAOP: aopExpAll } = perf.company;

  // Next year's AOP of each vertical, by the rule of Board Review: committed lines of active verticals.
  const nyAop = new Map<string, number>();
  for (const p of planLines) if (p.included !== false) nyAop.set(p.business_unit_id, (nyAop.get(p.business_unit_id) ?? 0) + committedBrokerage(p));

  let rows = rowsOf(bus)
    .map((b: any) => {
      const { revAOP: aop, revenue: act, fyRevAOP: fy } = perf.of(b.id);
      const ny = b.is_active ? nyAop.get(b.id) ?? 0 : 0, le = base.of(b.id).revenue;
      const delivery = pct(act, aop);
      const growth = ny > 0 ? growthOn(ny, le) : null;
      return { id: b.id, code: b.code, name: b.name, aop, act, fy, le, ny, delivery, growth, status: aop > 0 ? attainment(delivery) : null, planned: ny > 0, active: !!b.is_active };
    })
    .filter((r) => r.active || r.fy > 0 || r.act > 0);
  if (scopeBuId) rows = rows.filter((r) => r.id === scopeBuId);
  rows.sort((a, b) => b.aop - a.aop);

  const tot = rows.reduce(
    (t, r) => ({ aop: t.aop + r.aop, act: t.act + r.act, fy: t.fy + r.fy, le: t.le + r.le, ny: t.ny + r.ny, base: t.base + (r.planned ? r.le : 0) }),
    { aop: 0, act: 0, fy: 0, le: 0, ny: 0, base: 0 }
  );
  const totDelivery = pct(tot.act, tot.aop), totGrowth = tot.ny > 0 ? growthOn(tot.ny, tot.base) : null;
  const toPlan = rows.filter((r) => r.active).length, plannedCount = rows.filter((r) => r.planned).length;

  // Company P&L (all postings, incl. unallocated) — AOP vs Actual
  const aopEbitda = aopRevAll - aopExpAll;
  const actEbitda = actRevAll - actExpAll;

  return (
    <>
      <PageHeader
        title="AOP Comparison"
        subtitle={`${CY_FY} AOP, actual and Latest Estimate beside the ${NY_FY} AOP, by vertical`}
      />

      <Stats className="mb-4">
        <Stat mark="aop" label="AOP to date" value={L(tot.aop)} sub={perf.label} />
        <Stat mark="act" label="Actual to date" value={L(tot.act)} sub="same months" />
        <Stat label="Achievement" value={tot.aop > 0 ? `${totDelivery.toFixed(0)}%` : "—"} tone={tot.aop === 0 ? undefined : totDelivery >= ON_TRACK ? "green" : "red"} sub="actual as a share of AOP" />
        <Stat mark="hi" label={`${NY_FY} AOP`} value={L(tot.ny)} sub={totGrowth === null ? "committed brokerage" : `${signed(totGrowth)} on Latest Estimate`} />
        <Stat label="Plan progress" value={`${plannedCount} of ${toPlan}`} sub="verticals with a plan" />
      </Stats>

      <Card>
        <CardHeader title="AOP, Actual and Next AOP by Vertical" tag={{ label: "Revenue (brokerage)" }} />
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="fm-table" style={{ minWidth: 1040 }}>
              <thead>
                <tr>
                  <th>Vertical</th>
                  <th className="r aop">AOP to date</th>
                  <th className="r act">Actual to date</th>
                  <th className="r">Achievement</th>
                  <th>Status</th>
                  <th className="r aop">{CY_FY} AOP, full year</th>
                  <th className="r">{CY_FY} Latest Estimate</th>
                  <th className="r hi">{NY_FY} AOP</th>
                  <th className="r hi">Growth on Latest Estimate</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="font-semibold"><UnitName name={r.name} code={r.code} /></td>
                    <td className="r">{L(r.aop)}</td>
                    <td className="r">{L(r.act)}</td>
                    <td className={`r font-semibold ${r.aop === 0 ? "text-ink-muted" : r.delivery >= ON_TRACK ? "text-edgreen" : "text-edred"}`}>{r.aop > 0 ? `${r.delivery.toFixed(0)}%` : "—"}</td>
                    <td>{r.status ? <span className={`pill ${ATTAINMENT_PILL[r.status]}`}>{r.status}</span> : "—"}</td>
                    <td className="r">{L(r.fy)}</td>
                    <td className="r">{r.le > 0 ? L(r.le) : "—"}</td>
                    <td className="r">{r.planned ? L(r.ny) : r.active ? <span className="text-[12px] text-ink-muted">To be planned</span> : "—"}</td>
                    <td className={`r font-semibold ${r.growth == null ? "" : r.growth >= 0 ? "text-edgreen" : "text-edred"}`}>{r.growth == null ? "—" : signed(r.growth)}</td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={9} className="text-center text-ink-subtle py-6">No AOP or actual figures are available yet.</td></tr>}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className="font-bold border-t-2 border-[var(--border)]">
                    <td>Total</td>
                    <td className="r">{L(tot.aop)}</td>
                    <td className="r">{L(tot.act)}</td>
                    <td className="r">{tot.aop > 0 ? `${totDelivery.toFixed(0)}%` : "—"}</td>
                    <td></td>
                    <td className="r">{L(tot.fy)}</td>
                    <td className="r">{L(tot.le)}</td>
                    <td className="r">{L(tot.ny)}</td>
                    <td className="r">{totGrowth == null ? "—" : signed(totGrowth)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </CardBody>
      </Card>

      {!scopeBuId && (
        <Card className="mt-4">
          <CardHeader title={`Company P&L, ${perf.label}`} tag={{ label: "All posted entries" }} />
          <CardBody className="overflow-x-auto p-0">
            <table className="fm-table" style={{ minWidth: 560 }}>
              <thead>
                <tr>
                  <th>Line</th>
                  <th className="r aop">AOP to date</th>
                  <th className="r act">Actual to date</th>
                  <th className="r">Variance</th>
                  <th className="r">Variance %</th>
                </tr>
              </thead>
              <tbody>
                <PLRow label="Revenue" aop={aopRevAll} act={actRevAll} good="up" />
                <PLRow label="Operating Cost" aop={aopExpAll} act={actExpAll} good="down" />
                <PLRow label="EBITDA" aop={aopEbitda} act={actEbitda} good="up" bold />
                <tr>
                  <td className="font-semibold">EBITDA Margin</td>
                  <td className="r">{pct(aopEbitda, aopRevAll).toFixed(1)}%</td>
                  <td className="r">{pct(actEbitda, actRevAll).toFixed(1)}%</td>
                  <td className="r" colSpan={2}>{(pct(actEbitda, actRevAll) - pct(aopEbitda, aopRevAll)).toFixed(1)} points</td>
                </tr>
              </tbody>
            </table>
          </CardBody>
        </Card>
      )}

      <p className="mt-2 text-[12.5px] text-ink-muted">
        Achievement compares the posted months ({perf.label}) with the AOP of the same months: {ATTAINMENT_NOTE}. Growth compares the {NY_FY} AOP with this year&apos;s
        Latest Estimate, for the {plannedCount} of {toPlan} verticals that have a plan so far.
      </p>

      <div className="mt-4">
        <AIInsightsCard
          page="budget-aop"
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            view: "AOP comparison",
            scope: scopeBuId ? "single vertical" : "company-wide",
            cy_fy: CY_FY,
            ny_fy: NY_FY,
            cy_aop_rev_lakh: +(tot.aop / 1e5).toFixed(1),
            cy_actual_rev_lakh: +(tot.act / 1e5).toFixed(1),
            delivery_pct: +totDelivery.toFixed(0),
            cy_latest_estimate_rev_lakh: +(tot.le / 1e5).toFixed(1),
            ny_aop_rev_lakh: +(tot.ny / 1e5).toFixed(1),
            ...(totGrowth !== null && { ny_growth_on_latest_estimate_pct: +totGrowth.toFixed(1) }),
            verticals_drafted: plannedCount,
            verticals_total: toPlan,
            company_aop_ebitda_lakh: +(aopEbitda / 1e5).toFixed(1),
            company_actual_ebitda_lakh: +(actEbitda / 1e5).toFixed(1),
            under_delivering: rows.filter((r) => r.aop > 0 && r.delivery < 95).map((r) => ({ name: unitLabel(r), delivery_pct: +r.delivery.toFixed(0) })),
          }}
        />
      </div>
    </>
  );
}

function PLRow({ label, aop, act, good, bold }: { label: string; aop: number; act: number; good: "up" | "down"; bold?: boolean }) {
  const varc = act - aop;
  const tone = (good === "up" ? varc >= 0 : varc <= 0) ? "text-edgreen" : bold ? "text-gold" : "text-edred"; // EBITDA is never red
  return (
    <tr className={bold ? "font-bold border-t border-[var(--border)]" : ""}>
      <td className="font-semibold">{label}</td>
      <td className="r text-ink-subtle">{L(aop)}</td>
      <td className="r">{L(act)}</td>
      <td className={`r ${tone}`}><Money v={varc} plus /></td>
      <td className={`r ${tone}`}>{aop > 0 ? `${varc >= 0 ? "+" : ""}${((varc / aop) * 100).toFixed(1)}%` : "—"}</td>
    </tr>
  );
}

