import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import ReconBridge, { type BridgeRow } from "@/components/recon/recon-bridge";
import AIInsightsCard from "@/components/ai/ai-insights-card";

export const dynamic = "force-dynamic";
const CY_FY = "FY 2026-27";
const SENTINEL = "00000000-0000-0000-0000-000000000000";
const L = (v: number) => `${v < 0 ? "−" : ""}₹${Math.abs(v / 1e5).toFixed(1)}L`;

export default async function RevenueReconBridgePage() {
  await requireUser();
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: membership } = (await supabase
    .from("org_members").select("org_id").eq("user_id", user?.id ?? "").limit(1).single()) as
    { data: { org_id: string } | null };
  if (!membership) return null;
  const orgId = membership.org_id;

  const [{ data: accts }, { data: cmp }, { data: bus }] = await Promise.all([
    supabase.rpc("fn_account_bridge", { p_org_id: orgId, p_cy_fy: CY_FY }),
    supabase.rpc("fn_aop_vs_actual", { p_org_id: orgId, p_cy_fy: CY_FY }),
    supabase.from("business_units").select("id, name").eq("org_id", orgId),
  ]);

  const streams: BridgeRow[] = (accts ?? [])
    .filter((a: any) => a.account_type === "revenue")
    .map((a: any) => ({ label: a.account_name, aop: Number(a.aop), actual: Number(a.actual) }));

  const buName = new Map((bus ?? []).map((b: any) => [b.id, b.name]));
  const vertMovers = (cmp ?? [])
    .filter((r: any) => r.business_unit_id && r.business_unit_id !== SENTINEL)
    .map((r: any) => ({ name: buName.get(r.business_unit_id) ?? "—", aop: Number(r.aop_revenue), actual: Number(r.actual_revenue), variance: Number(r.actual_revenue) - Number(r.aop_revenue) }))
    .sort((a, b) => Math.abs(b.variance) - Math.abs(a.variance))
    .slice(0, 6);

  const opening = streams.reduce((s, r) => s + r.aop, 0);
  const closing = streams.reduce((s, r) => s + r.actual, 0);
  const net = closing - opening;

  return (
    <>
      <PageHeader title="Revenue Recon Bridge" subtitle={`How ${CY_FY} AOP revenue walks to actual — by revenue stream`} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <Stat label="AOP Revenue" value={L(opening)} tone="gold" />
        <Stat label="Actual Revenue" value={L(closing)} tone="navy" />
        <Stat label="Net Variance" value={`${net >= 0 ? "+" : ""}${L(net)}`} tone={net >= 0 ? "green" : "red"} sub={net >= 0 ? "favourable" : "adverse"} />
        <Stat label="Attainment" value={`${opening > 0 ? ((closing / opening) * 100).toFixed(0) : 0}%`} tone="green" sub="actual ÷ AOP" />
      </div>

      <ReconBridge
        title="AOP → Actual Revenue Bridge"
        tag={{ label: "by revenue stream", tone: "navy" }}
        openingLabel="AOP Revenue"
        closingLabel="Actual Revenue"
        rows={streams}
        goodWhenUp
      />

      <Card className="mt-4">
        <CardHeader title="Top Vertical Movers" tag={{ label: "AOP vs actual", tone: "gold" }} />
        <CardBody className="p-0">
          <table className="fm-table">
            <thead>
              <tr><th>Vertical</th><th className="r">AOP</th><th className="r">Actual</th><th className="r">Variance</th></tr>
            </thead>
            <tbody>
              {vertMovers.map((v) => (
                <tr key={v.name}>
                  <td className="font-semibold">{v.name}</td>
                  <td className="r text-ink-subtle">{L(v.aop)}</td>
                  <td className="r">{L(v.actual)}</td>
                  <td className={`r font-semibold ${v.variance >= 0 ? "text-edgreen" : "text-edred"}`}>{v.variance >= 0 ? "+" : ""}{L(v.variance)}</td>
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
          title="🤖 FINMIND Revenue Bridge Advisor"
          context={{
            org: "Edme Insurance Brokers Limited",
            view: "revenue reconciliation bridge (AOP → actual)",
            fy: CY_FY,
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
