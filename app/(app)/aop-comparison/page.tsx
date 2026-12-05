import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import AIInsightsCard from "@/components/ai/ai-insights-card";

export const dynamic = "force-dynamic";

const CY_FY = "FY 2026-27"; // approved budget + actuals
const NY_FY = "FY 2027-28"; // new AOP plan being built
const CONV = 60;
const L = (v: number) => `₹${(v / 1e5).toFixed(1)}L`;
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
    const { data: myBu } = await supabase
      .from("business_units").select("id").eq("org_id", orgId).eq("manager_user_id", user.id).maybeSingle();
    scopeBuId = (myBu as any)?.id ?? null;
  }

  const SENTINEL = "00000000-0000-0000-0000-000000000000";
  const [{ data: bus }, { data: cmp }, { data: planLines }] = await Promise.all([
    supabase.from("business_units").select("id, code, name").eq("org_id", orgId).order("code"),
    // Server-side aggregate (posted JE + budget lines both exceed the 1000-row
    // API cap, so summing raw rows client-side under-counts).
    supabase.rpc("fn_aop_vs_actual", { p_org_id: orgId, p_cy_fy: CY_FY }),
    supabase.from("aop_plan_lines")
      .select("business_unit_id, planned_premium, brokerage_pct, conversion_pct, basis")
      .eq("org_id", orgId).eq("fiscal_year", NY_FY),
  ]);

  // FY26-27 AOP vs Actual per BU + company totals (sentinel row)
  const cyAct = new Map<string, number>();
  const cyAop = new Map<string, number>();
  let actRevAll = 0, actExpAll = 0, aopRevAll = 0, aopExpAll = 0;
  (cmp ?? []).forEach((r: any) => {
    if (r.business_unit_id === SENTINEL) {
      actRevAll = Number(r.actual_revenue); actExpAll = Number(r.actual_expense);
      aopRevAll = Number(r.aop_revenue); aopExpAll = Number(r.aop_expense);
    } else if (r.business_unit_id) {
      cyAct.set(r.business_unit_id, Number(r.actual_revenue));
      cyAop.set(r.business_unit_id, Number(r.aop_revenue));
    }
  });

  // FY27-28 new AOP revenue per BU (same rule as the financial engine loader)
  const nyAop = new Map<string, number>();
  const nyBuSet = new Set<string>();
  (planLines ?? []).forEach((p: any) => {
    const counts = p.basis === "renewal" || Number(p.conversion_pct) >= CONV;
    if (!counts || !p.business_unit_id) return;
    nyBuSet.add(p.business_unit_id);
    nyAop.set(p.business_unit_id, (nyAop.get(p.business_unit_id) ?? 0) + (Number(p.planned_premium) * Number(p.brokerage_pct)) / 100);
  });

  let rows = (bus ?? [])
    .map((b: any) => {
      const aop = cyAop.get(b.id) ?? 0;
      const act = cyAct.get(b.id) ?? 0;
      const ny = nyAop.get(b.id) ?? 0;
      const delivery = pct(act, aop);
      const growth = act > 0 && ny > 0 ? ((ny - act) / act) * 100 : null;
      const dStatus = aop === 0 ? "—" : delivery >= 100 ? "Above plan" : delivery >= 95 ? "On plan" : delivery >= 85 ? "Slightly under" : "Below plan";
      return { id: b.id, code: b.code, name: b.name, aop, act, ny, delivery, growth, dStatus, planned: ny > 0 };
    })
    .filter((r) => r.aop > 0 || r.act > 0 || r.ny > 0);
  if (scopeBuId) rows = rows.filter((r) => r.id === scopeBuId);
  rows.sort((a, b) => b.aop - a.aop);

  const tot = rows.reduce(
    (t, r) => ({ aop: t.aop + r.aop, act: t.act + r.act, ny: t.ny + r.ny }),
    { aop: 0, act: 0, ny: 0 }
  );
  const totDelivery = pct(tot.act, tot.aop);
  const plannedCount = rows.filter((r) => r.planned).length;

  // Company P&L (all postings, incl. unallocated) — AOP vs Actual
  const aopEbitda = aopRevAll - aopExpAll;
  const actEbitda = actRevAll - actExpAll;

  const DSTAT: Record<string, string> = {
    "Above plan": "pill-green", "On plan": "pill-navy", "Slightly under": "pill-gold", "Below plan": "pill-red",
  };

  return (
    <>
      <PageHeader
        title="AOP Comparison"
        subtitle={`${CY_FY} plan vs delivery, and the ${NY_FY} draft plan — by vertical`}
      />

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
        <Stat label={`${CY_FY} AOP`} value={L(tot.aop)} tone="gold" sub="planned revenue" />
        <Stat label={`${CY_FY} Actual`} value={L(tot.act)} tone="navy" sub="delivered revenue" />
        <Stat label="Delivery" value={`${totDelivery.toFixed(0)}%`} tone={totDelivery >= 95 ? "green" : "red"} sub="actual ÷ AOP" />
        <Stat label={`${NY_FY} AOP`} value={L(tot.ny)} tone="gold" sub="new draft plan" />
        <Stat label="Plan Progress" value={`${plannedCount}/${rows.length}`} tone={plannedCount === rows.length ? "green" : "gold"} sub="verticals drafted" />
      </div>

      <Card>
        <CardHeader title="Plan vs Actual vs New Plan — by Vertical" tag={{ label: "Revenue (brokerage)", tone: "navy" }} />
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead>
                <tr>
                  <th>Vertical</th>
                  <th className="r">{CY_FY} AOP</th>
                  <th className="r">{CY_FY} Actual</th>
                  <th className="r">Delivery</th>
                  <th>Status</th>
                  <th className="r">{NY_FY} AOP</th>
                  <th className="r">Growth vs Actual</th>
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
                    <td className="r">{r.ny > 0 ? L(r.ny) : <span className="text-ink-muted text-[11px]">to plan</span>}</td>
                    <td className={`r font-semibold ${r.growth == null ? "" : r.growth >= 0 ? "text-edgreen" : "text-edred"}`}>
                      {r.growth == null ? "—" : `${r.growth >= 0 ? "+" : ""}${r.growth.toFixed(0)}%`}
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={7} className="text-center text-ink-subtle py-6">No AOP or actuals loaded yet.</td></tr>}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className="font-bold border-t-2 border-[var(--border)]">
                    <td>Total</td>
                    <td className="r">{L(tot.aop)}</td>
                    <td className="r">{L(tot.act)}</td>
                    <td className="r">{totDelivery.toFixed(0)}%</td>
                    <td></td>
                    <td className="r">{L(tot.ny)}</td>
                    <td className="r">{tot.act > 0 && tot.ny > 0 ? `${((tot.ny - tot.act) / tot.act) * 100 >= 0 ? "+" : ""}${(((tot.ny - tot.act) / tot.act) * 100).toFixed(0)}%` : "—"}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </CardBody>
      </Card>

      {!scopeBuId && (
        <Card className="mt-4">
          <CardHeader title={`Company P&L — ${CY_FY} AOP vs Actual`} tag={{ label: "all postings", tone: "gold" }} />
          <CardBody className="p-0">
            <table className="fm-table">
              <thead>
                <tr>
                  <th>Line</th>
                  <th className="r">{CY_FY} AOP</th>
                  <th className="r">{CY_FY} Actual</th>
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
        Per-vertical figures are brokerage revenue by business head. Delivery = {CY_FY} actual ÷ AOP. The {NY_FY} column is the new AOP
        being built in AOP / Budget ({plannedCount} of {rows.length} verticals drafted so far); Growth vs Actual shows the stretch the
        draft plan sets over what each vertical is delivering this year. The company P&L adds operating cost to show plan-vs-actual EBITDA.
      </p>

      <div className="mt-4">
        <AIInsightsCard
          page="budget-aop"
          density="wide"
          title="🤖 FINMIND AOP Advisor"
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

function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone: "navy" | "green" | "gold" | "red" }) {
  const color = { navy: "text-navy", green: "text-edgreen", gold: "text-gold", red: "text-edred" }[tone];
  return (
    <Card>
      <CardBody className="py-3">
        <div className="text-[10px] uppercase tracking-wider font-bold text-ink-subtle">{label}</div>
        <div className={`font-mono text-[20px] font-bold mt-0.5 ${color}`}>{value}</div>
        {sub && <div className="text-[10px] text-ink-muted mt-0.5">{sub}</div>}
      </CardBody>
    </Card>
  );
}
