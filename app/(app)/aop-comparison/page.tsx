import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import Money from "@/components/ui/money";
import Stat from "@/components/ui/stat";
import { ownVertical } from "@/lib/own-vertical";
import NoVertical from "@/components/ui/no-vertical";
import { fyFor } from "@/lib/dept-costs/model";
import { committedBrokerage } from "@/lib/aop/economics";
import { loadPlanLines } from "@/lib/aop/plan-lines";
import { loadPerformance } from "@/lib/performance";

export const dynamic = "force-dynamic";

const CY_FY = fyFor(0); // approved budget + actuals
const NY_FY = fyFor(1); // new AOP plan being built
const L = (v: number | string) => <Money v={v} />;
const pct = (n: number, d: number) => (d > 0 ? (n / d) * 100 : 0);

export default async function AOPComparisonPage() {
  await requireUser();
  const supabase = createClient();

  const { data: { user } } = await supabase.auth.getUser();
  const { data: membership } = (await supabase
    .from("org_members").select("org_id, role").eq("user_id", user?.id ?? "").limit(1).single()) as
    { data: { org_id: string; role: string } | null };
  if (!membership) return null;
  const orgId = membership.org_id;
  const role = (membership.role || "").toLowerCase();

  let scopeBuId: string | null = null;
  if (role === "bh" && user) {
    const mine = await ownVertical(supabase, orgId, user.id);
    if (!mine) return <NoVertical />;
    scopeBuId = mine.id;
  }

  const [{ data: bus }, perf, planLines] = await Promise.all([
    supabase.from("business_units").select("id, code, name").eq("org_id", orgId).order("code"),
    loadPerformance(supabase, orgId),
    loadPlanLines(supabase, orgId, NY_FY),
  ]);

  const { revenue: actRevAll, expense: actExpAll, revAOP: aopRevAll, expAOP: aopExpAll } = perf.company;

  // FY27-28 new AOP revenue per BU (same rule as the financial engine loader)
  const nyAop = new Map<string, number>();
  const nyBuSet = new Set<string>();
  (planLines ?? []).forEach((p: any) => {
    if (!p.business_unit_id) return;
    nyBuSet.add(p.business_unit_id);
    nyAop.set(p.business_unit_id, (nyAop.get(p.business_unit_id) ?? 0) + committedBrokerage(p));
  });

  let rows = (bus ?? [])
    .map((b: any) => {
      const { revAOP: aop, revenue: act, fyRevAOP: fy } = perf.of(b.id);
      const ny = nyAop.get(b.id) ?? 0;
      const delivery = pct(act, aop);
      const growth = fy > 0 && ny > 0 ? ((ny - fy) / fy) * 100 : null;
      const dStatus = aop === 0 ? "—" : delivery >= 100 ? "Above AOP" : delivery >= 95 ? "On AOP" : delivery >= 85 ? "Marginally below AOP" : "Below AOP";
      return { id: b.id, code: b.code, name: b.name, aop, act, fy, ny, delivery, growth, dStatus, planned: ny > 0 };
    })
    .filter((r) => r.aop > 0 || r.act > 0 || r.ny > 0);
  if (scopeBuId) rows = rows.filter((r) => r.id === scopeBuId);
  rows.sort((a, b) => b.aop - a.aop);

  const tot = rows.reduce(
    (t, r) => ({ aop: t.aop + r.aop, act: t.act + r.act, fy: t.fy + r.fy, ny: t.ny + r.ny, base: t.base + (r.ny > 0 ? r.fy : 0) }),
    { aop: 0, act: 0, fy: 0, ny: 0, base: 0 }
  );
  const totDelivery = pct(tot.act, tot.aop);
  const plannedCount = rows.filter((r) => r.planned).length;

  // Company P&L (all postings, incl. unallocated) — AOP vs Actual
  const aopEbitda = aopRevAll - aopExpAll;
  const actEbitda = actRevAll - actExpAll;

  const DSTAT: Record<string, string> = {
    "Above AOP": "pill-green", "On AOP": "pill-navy", "Marginally below AOP": "pill-gold", "Below AOP": "pill-red",
  };

  return (
    <>
      <PageHeader
        title="AOP Comparison"
        subtitle={`${CY_FY} AOP against actual performance, and the ${NY_FY} draft AOP by vertical`}
      />

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
        <Stat label="AOP to date" value={L(tot.aop)} tone="gold" sub={perf.label} />
        <Stat label="Actual to date" value={L(tot.act)} tone="navy" sub="same months" />
        <Stat label="Achievement" value={`${totDelivery.toFixed(0)}%`} tone={totDelivery >= 95 ? "green" : "red"} sub="actual ÷ AOP" />
        <Stat label={`${NY_FY} AOP`} value={L(tot.ny)} tone="gold" sub="new draft plan" />
        <Stat label="Plan Progress" value={`${plannedCount}/${rows.length}`} tone={plannedCount === rows.length ? "green" : "gold"} sub="verticals drafted" />
      </div>

      <Card>
        <CardHeader title="AOP, Actual and Draft AOP by Vertical" tag={{ label: "Revenue (brokerage)", tone: "navy" }} />
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead>
                <tr>
                  <th>Vertical</th>
                  <th className="r">AOP to date</th>
                  <th className="r">Actual to date</th>
                  <th className="r">Achievement</th>
                  <th>Status</th>
                  <th className="r">{CY_FY} AOP, full year</th>
                  <th className="r">{NY_FY} AOP</th>
                  <th className="r">Growth on this year's AOP</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="font-semibold">{r.name}</td>
                    <td className="r text-ink-subtle">{L(r.aop)}</td>
                    <td className="r">{L(r.act)}</td>
                    <td className={`r font-semibold ${r.delivery >= 95 ? "text-edgreen" : "text-edred"}`}>{r.aop > 0 ? `${r.delivery.toFixed(0)}%` : "—"}</td>
                    <td>{r.dStatus === "—" ? <span className="text-ink-muted text-[11px]">—</span> : <span className={`pill ${DSTAT[r.dStatus]}`}>{r.dStatus}</span>}</td>
                    <td className="r text-ink-subtle">{L(r.fy)}</td>
                    <td className="r">{r.ny > 0 ? L(r.ny) : <span className="text-ink-muted text-[11px]">to plan</span>}</td>
                    <td className={`r font-semibold ${r.growth == null ? "" : r.growth >= 0 ? "text-edgreen" : "text-edred"}`}>
                      {r.growth == null ? "—" : `${r.growth >= 0 ? "+" : ""}${r.growth.toFixed(0)}%`}
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={8} className="text-center text-ink-subtle py-6">No AOP or actual figures are available yet.</td></tr>}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className="font-bold border-t-2 border-[var(--border)]">
                    <td>Total</td>
                    <td className="r">{L(tot.aop)}</td>
                    <td className="r">{L(tot.act)}</td>
                    <td className="r">{totDelivery.toFixed(0)}%</td>
                    <td></td>
                    <td className="r">{L(tot.fy)}</td>
                    <td className="r">{L(tot.ny)}</td>
                    <td className="r">{tot.base > 0 ? `${tot.ny >= tot.base ? "+" : ""}${(((tot.ny - tot.base) / tot.base) * 100).toFixed(0)}%` : "—"}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </CardBody>
      </Card>

      {!scopeBuId && (
        <Card className="mt-4">
          <CardHeader title={`Company P&L, ${perf.label}`} tag={{ label: "all postings", tone: "gold" }} />
          <CardBody className="p-0">
            <table className="fm-table">
              <thead>
                <tr>
                  <th>Line</th>
                  <th className="r">AOP to date</th>
                  <th className="r">Actual to date</th>
                  <th className="r">Variance</th>
                  <th className="r">Var %</th>
                </tr>
              </thead>
              <tbody>
                <PLRow label="Revenue" aop={aopRevAll} act={actRevAll} good="up" />
                <PLRow label="Operating Cost" aop={aopExpAll} act={actExpAll} good="down" />
                <PLRow label="EBITDA" aop={aopEbitda} act={actEbitda} good="up" bold />
                <tr>
                  <td className="font-semibold">EBITDA Margin</td>
                  <td className="r text-ink-subtle">{pct(aopEbitda, aopRevAll).toFixed(1)}%</td>
                  <td className="r">{pct(actEbitda, actRevAll).toFixed(1)}%</td>
                  <td className="r" colSpan={2}>{(pct(actEbitda, actRevAll) - pct(aopEbitda, aopRevAll)).toFixed(1)} pts</td>
                </tr>
              </tbody>
            </table>
          </CardBody>
        </Card>
      )}

      <p className="text-[11px] text-ink-muted mt-2">
        Achievement compares the months that have ended ({perf.label}) with the AOP for the same months. Growth compares the {NY_FY} plan with this
        year&apos;s full AOP, for the {plannedCount} of {rows.length} verticals that have a plan so far.
      </p>

      <div className="mt-4">
        <AIInsightsCard
          page="budget-aop"
          density="wide"
          title="FINMIND AOP Advisor"
          context={{
            org: "Edme Insurance Brokers Limited",
            view: "AOP comparison",
            scope: scopeBuId ? "single vertical" : "company-wide",
            cy_fy: CY_FY,
            ny_fy: NY_FY,
            cy_aop_rev_lakh: +(tot.aop / 1e5).toFixed(1),
            cy_actual_rev_lakh: +(tot.act / 1e5).toFixed(1),
            delivery_pct: +totDelivery.toFixed(0),
            ny_aop_rev_lakh: +(tot.ny / 1e5).toFixed(1),
            verticals_drafted: plannedCount,
            verticals_total: rows.length,
            company_aop_ebitda_lakh: +(aopEbitda / 1e5).toFixed(1),
            company_actual_ebitda_lakh: +(actEbitda / 1e5).toFixed(1),
            under_delivering: rows.filter((r) => r.aop > 0 && r.delivery < 95).map((r) => ({ name: r.name, delivery_pct: +r.delivery.toFixed(0) })),
          }}
        />
      </div>
    </>
  );
}

function PLRow({ label, aop, act, good, bold }: { label: string; aop: number; act: number; good: "up" | "down"; bold?: boolean }) {
  const varc = act - aop;
  const favorable = good === "up" ? varc >= 0 : varc <= 0;
  return (
    <tr className={bold ? "font-bold border-t border-[var(--border)]" : ""}>
      <td className="font-semibold">{label}</td>
      <td className="r text-ink-subtle">{L(aop)}</td>
      <td className="r">{L(act)}</td>
      <td className={`r ${favorable ? "text-edgreen" : "text-edred"}`}>{varc >= 0 ? "+" : ""}{L(varc)}</td>
      <td className={`r ${favorable ? "text-edgreen" : "text-edred"}`}>{aop !== 0 ? `${varc >= 0 ? "+" : ""}${((varc / aop) * 100).toFixed(1)}%` : "—"}</td>
    </tr>
  );
}

