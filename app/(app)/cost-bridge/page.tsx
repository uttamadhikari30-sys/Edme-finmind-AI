import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import { Card, CardBody } from "@/components/ui/card";
import ReconBridge, { type BridgeRow } from "@/components/recon/recon-bridge";
import AIInsightsCard from "@/components/ai/ai-insights-card";

export const dynamic = "force-dynamic";
const CY_FY = "FY 2026-27";
const L = (v: number) => `${v < 0 ? "−" : ""}₹${Math.abs(v / 1e5).toFixed(1)}L`;

export default async function CostBridgePage() {
  await requireUser();
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: membership } = (await supabase
    .from("org_members").select("org_id").eq("user_id", user?.id ?? "").limit(1).single()) as
    { data: { org_id: string } | null };
  if (!membership) return null;
  const orgId = membership.org_id;

  const { data: accts } = await supabase.rpc("fn_account_bridge", { p_org_id: orgId, p_cy_fy: CY_FY });

  const lines: BridgeRow[] = (accts ?? [])
    .filter((a: any) => a.account_type === "expense")
    .map((a: any) => ({ label: a.account_name, aop: Number(a.aop), actual: Number(a.actual) }));

  const opening = lines.reduce((s, r) => s + r.aop, 0);
  const closing = lines.reduce((s, r) => s + r.actual, 0);
  const net = closing - opening; // negative = under budget = good
  const biggest = [...lines].sort((a, b) => Math.abs(b.actual - b.aop) - Math.abs(a.actual - a.aop))[0];

  return (
    <>
      <PageHeader title="Cost Bridge" subtitle={`How ${CY_FY} AOP operating cost walks to actual — by cost line`} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <Stat label="AOP Cost" value={L(opening)} tone="gold" />
        <Stat label="Actual Cost" value={L(closing)} tone="navy" />
        <Stat label="Net Variance" value={`${net >= 0 ? "+" : ""}${L(net)}`} tone={net <= 0 ? "green" : "red"} sub={net <= 0 ? "under budget" : "over budget"} />
        <Stat label="Cost Ratio" value={`${opening > 0 ? ((closing / opening) * 100).toFixed(0) : 0}%`} tone={net <= 0 ? "green" : "red"} sub="actual ÷ AOP" />
      </div>

      <ReconBridge
        title="AOP → Actual Cost Bridge"
        tag={{ label: "by cost line", tone: "navy" }}
        openingLabel="AOP Operating Cost"
        closingLabel="Actual Operating Cost"
        rows={lines}
        goodWhenUp={false}
      />

      <p className="text-[11px] text-ink-muted mt-2">
        Green movement = spend below plan (favourable); red = overspend. Largest swing: {biggest ? `${biggest.label} (${(biggest.actual - biggest.aop) >= 0 ? "+" : ""}${L(biggest.actual - biggest.aop)})` : "—"}.
      </p>

      <div className="mt-4">
        <AIInsightsCard
          page="admin-expenses"
          density="wide"
          title="🤖 FINMIND Cost Bridge Advisor"
          context={{
            org: "Edme Insurance Brokers Limited",
            view: "cost reconciliation bridge (AOP → actual)",
            fy: CY_FY,
            aop_cost_lakh: +(opening / 1e5).toFixed(1),
            actual_cost_lakh: +(closing / 1e5).toFixed(1),
            net_variance_lakh: +(net / 1e5).toFixed(1),
            favourable: net <= 0,
            lines: lines.map((l) => ({ name: l.label, aop_lakh: +(l.aop / 1e5).toFixed(1), actual_lakh: +(l.actual / 1e5).toFixed(1), var_lakh: +((l.actual - l.aop) / 1e5).toFixed(1) })),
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
