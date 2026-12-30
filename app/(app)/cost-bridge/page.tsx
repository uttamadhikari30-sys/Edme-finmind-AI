import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import { Card, CardBody } from "@/components/ui/card";
import ReconBridge, { type BridgeRow } from "@/components/recon/recon-bridge";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import Money from "@/components/ui/money";
import NoMonthYet from "@/components/ui/no-month-yet";
import Stat from "@/components/ui/stat";
import { loadPerformance } from "@/lib/performance";

export const dynamic = "force-dynamic";
const L = (v: number | string) => <Money v={v} />;

export default async function CostBridgePage() {
  await requireUser();
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: membership, error } = (await supabase
    .from("org_members").select("org_id").eq("user_id", user?.id ?? "").limit(1).maybeSingle()) as
    { data: { org_id: string } | null; error: any };
  if (error) throw error;
  if (!membership) return null;
  const orgId = membership.org_id;

  const perf = await loadPerformance(supabase, orgId);
  if (!perf.months) return <NoMonthYet title="Cost Bridge" subtitle={`From AOP to actual by cost line, ${perf.fy}`} body="The bridge compares cost with the AOP for the months that have their revenue and cost posted." />;

  const lines: BridgeRow[] = perf.accounts.filter((a) => a.type === "expense").map((a) => ({ label: a.name, aop: a.aop, actual: a.actual }));

  const opening = lines.reduce((s, r) => s + r.aop, 0);
  const closing = lines.reduce((s, r) => s + r.actual, 0);
  const net = closing - opening; // negative = under budget = good
  const biggest = [...lines].sort((a, b) => Math.abs(b.actual - b.aop) - Math.abs(a.actual - a.aop))[0];

  return (
    <>
      <PageHeader title="Cost Bridge" subtitle={`From AOP to actual by cost line, ${perf.label}`} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
        <Stat label="AOP Cost" value={L(opening)} tone="gold" />
        <Stat label="Actual Cost" value={L(closing)} tone="navy" />
        <Stat label="Net Variance" value={<Money v={net} plus />} tone={net <= 0 ? "green" : "red"} sub={net <= 0 ? "at or below AOP" : "above AOP"} />
        <Stat label="Cost Ratio" value={`${opening > 0 ? `${((closing / opening) * 100).toFixed(0)}%` : "—"}`} tone={net <= 0 ? "green" : "red"} sub="actual ÷ AOP" />
      </div>

      <ReconBridge
        title="AOP to Actual Cost Bridge"
        tag={{ label: "by cost line", tone: "navy" }}
        openingLabel="AOP Operating Cost"
        closingLabel="Actual Operating Cost"
        rows={lines}
        goodWhenUp={false}
      />

      <p className="text-[11px] text-ink-muted mt-2">
        Green indicates cost below AOP (favourable); red indicates cost above AOP. Largest movement: {biggest ? <>{biggest.label} (<Money v={biggest.actual - biggest.aop} plus />)</> : "—"}.
      </p>

      <div className="mt-4">
        <AIInsightsCard
          page="admin-expenses"
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            view: "cost reconciliation bridge (AOP to actual)",
            fy: perf.fy,
            period: `${perf.label}, AOP and actual for the same months`,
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

