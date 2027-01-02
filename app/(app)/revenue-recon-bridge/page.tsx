import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import ReconBridge, { type BridgeRow } from "@/components/recon/recon-bridge";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import Money from "@/components/ui/money";
import NoMonthYet from "@/components/ui/no-month-yet";
import Stat, { Stats } from "@/components/ui/stat";
import UnitName from "@/components/ui/unit-name";
import { loadPerformance, type Perf } from "@/lib/performance";
import { rowsOf } from "@/lib/supabase/rows";
import { unitLabel } from "@/lib/scope";
import { unassigned, UNASSIGNED } from "@/lib/unassigned";

export const dynamic = "force-dynamic";
const L = (v: number | string) => <Money v={v} />;

export default async function RevenueReconBridgePage() {
  await requireUser();
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: membership, error } = (await supabase
    .from("org_members").select("org_id").eq("user_id", user?.id ?? "").limit(1).maybeSingle()) as
    { data: { org_id: string } | null; error: any };
  if (error) throw error;
  if (!membership) return null;
  const orgId = membership.org_id;

  const [perf, unitsQ] = await Promise.all([
    loadPerformance(supabase, orgId),
    supabase.from("business_units").select("id, code, name").eq("org_id", orgId),
  ]);

  if (!perf.months) return <NoMonthYet title="Revenue Bridge" subtitle={`From AOP to actual by revenue stream, ${perf.fy}`} body="The bridge compares revenue with the AOP for the months that have their revenue and cost posted." />;

  const streams: BridgeRow[] = perf.accounts.filter((a) => a.type === "revenue").map((a) => ({ label: a.name, aop: a.aop, actual: a.actual }));
  const units = rowsOf(unitsQ), rest = unassigned(perf, units.map((b) => b.id)), mover = (name: string, v: Perf) => ({ name, aop: v.revAOP, actual: v.revenue, variance: v.revenue - v.revAOP });
  const vertMovers = [...units.map((b) => mover(unitLabel(b), perf.of(b.id))), ...(rest ? [mover(UNASSIGNED, rest)] : [])]
    .filter((v) => Math.abs(v.aop) >= 1 || Math.abs(v.actual) >= 1)
    .sort((a, b) => Math.abs(b.variance) - Math.abs(a.variance))
    .slice(0, 6);

  const opening = streams.reduce((s, r) => s + r.aop, 0);
  const closing = streams.reduce((s, r) => s + r.actual, 0);
  const net = closing - opening;

  return (
    <>
      <PageHeader title="Revenue Bridge" subtitle={`From AOP to actual by revenue stream, ${perf.label}`} />

      <Stats className="mb-4">
        <Stat mark="aop" label="AOP Revenue" value={L(opening)} />
        <Stat mark="act" label="Actual Revenue" value={L(closing)} />
        <Stat label="Net Variance" value={<Money v={net} plus />} tone={net >= 0 ? "green" : "red"} sub={net >= 0 ? "favourable" : "adverse"} />
        <Stat label="Achievement" value={`${opening > 0 ? `${((closing / opening) * 100).toFixed(0)}%` : "—"}`} tone={closing >= opening ? "green" : "red"} sub="actual ÷ AOP" />
      </Stats>

      <ReconBridge
        title="AOP to Actual Revenue Bridge"
        tag={{ label: "by revenue stream" }}
        openingLabel="AOP Revenue"
        closingLabel="Actual Revenue"
        rows={streams}
        goodWhenUp
      />

      <Card className="mt-4">
        <CardHeader title="Largest Movements by Vertical" tag={{ label: "AOP vs actual" }} />
        <CardBody className="p-0">
          <table className="fm-table">
            <thead>
              <tr><th>Vertical</th><th className="r aop">AOP</th><th className="r act">Actual</th><th className="r">Variance</th></tr>
            </thead>
            <tbody>
              {vertMovers.map((v) => (
                <tr key={v.name}>
                  <td className="font-semibold"><UnitName name={v.name} /></td>
                  <td className="r">{L(v.aop)}</td>
                  <td className="r">{L(v.actual)}</td>
                  <td className={`r font-semibold ${v.variance >= 0 ? "text-edgreen" : "text-edred"}`}><Money v={v.variance} plus /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardBody>
      </Card>

      <div className="mt-4">
        <AIInsightsCard
          page="variance"
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            view: "revenue reconciliation bridge (AOP to actual)",
            fy: perf.fy,
            period: `${perf.label}, AOP and actual for the same months`,
            aop_revenue_lakh: +(opening / 1e5).toFixed(1),
            actual_revenue_lakh: +(closing / 1e5).toFixed(1),
            net_variance_lakh: +(net / 1e5).toFixed(1),
            streams: streams.map((s) => ({ name: s.label, aop_lakh: +(s.aop / 1e5).toFixed(1), actual_lakh: +(s.actual / 1e5).toFixed(1), var_lakh: +((s.actual - s.aop) / 1e5).toFixed(1) })),
            top_vertical_movers: vertMovers.map((v) => ({ name: v.name, var_lakh: +(v.variance / 1e5).toFixed(1) })),
          }}
        />
      </div>
    </>
  );
}

