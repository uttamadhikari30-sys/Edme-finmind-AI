import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import AIInsightsCard from "@/components/ai/ai-insights-card";

export const dynamic = "force-dynamic";

const L = (v: number) => `₹${(v / 1e5).toFixed(1)}L`;

export default async function MarketToTargetPage() {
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

  // Verticals + YTD actual revenue (all posted JE) + AOP revenue target (budget_lines)
  const [{ data: bus }, { data: jelRows }] = await Promise.all([
    supabase.from("business_units").select("id, code, name, manager_user_id").eq("org_id", orgId).order("code"),
    supabase
      .from("journal_entry_lines")
      .select(`debit_amount, credit_amount, business_unit_id, chart_of_accounts!inner(account_type), journal_entries!inner(status, org_id)`)
      .eq("journal_entries.status", "posted")
      .eq("journal_entries.org_id", orgId),
  ]);

  const actualByBu = new Map<string, number>();
  (jelRows ?? []).forEach((row: any) => {
    const buId: string | null = row.business_unit_id;
    if (!buId || row.chart_of_accounts?.account_type !== "revenue") return;
    actualByBu.set(buId, (actualByBu.get(buId) ?? 0) + (Number(row.credit_amount) - Number(row.debit_amount)));
  });

  const targetByBu = new Map<string, number>();
  const { data: budgets } = await supabase.from("budgets").select("id").eq("org_id", orgId).limit(1);
  if (budgets?.[0]) {
    const { data: bl } = await supabase
      .from("budget_lines")
      .select(`amount, business_unit_id, chart_of_accounts!inner(account_type)`)
      .eq("budget_id", budgets[0].id);
    (bl ?? []).forEach((row: any) => {
      if (!row.business_unit_id || row.chart_of_accounts?.account_type !== "revenue") return;
      targetByBu.set(row.business_unit_id, (targetByBu.get(row.business_unit_id) ?? 0) + Number(row.amount));
    });
  }

  // Months elapsed in the FY (Apr–Mar) → pace
  const now = new Date();
  const fyMonthIdx = now.getMonth() >= 3 ? now.getMonth() - 3 : now.getMonth() + 9; // 0..11
  const monthsElapsed = Math.min(12, fyMonthIdx + 1);
  const pace = monthsElapsed / 12;

  let rows = (bus ?? [])
    .map((b: any) => {
      const actual = actualByBu.get(b.id) ?? 0;
      const target = targetByBu.get(b.id) ?? 0;
      const attain = target > 0 ? (actual / target) * 100 : 0;
      const gap = Math.max(target - actual, 0);
      const runRate = monthsElapsed > 0 ? (actual / monthsElapsed) * 12 : 0;
      const projAttain = target > 0 ? (runRate / target) * 100 : 0;
      const status = projAttain >= 102 ? "Ahead" : projAttain >= 95 ? "On track" : projAttain >= 85 ? "At risk" : "Behind";
      return { id: b.id, name: b.name, code: b.code, actual, target, attain, gap, runRate, projAttain, status };
    })
    .filter((r) => r.actual > 0 || r.target > 0);
  if (scopeBuId) rows = rows.filter((r) => r.id === scopeBuId);
  rows.sort((a, b) => b.projAttain - a.projAttain);

  const tot = rows.reduce((t, r) => ({ actual: t.actual + r.actual, target: t.target + r.target, gap: t.gap + r.gap, runRate: t.runRate + r.runRate }), { actual: 0, target: 0, gap: 0, runRate: 0 });
  const totAttain = tot.target > 0 ? (tot.actual / tot.target) * 100 : 0;
  const totProj = tot.target > 0 ? (tot.runRate / tot.target) * 100 : 0;
  const onTrack = rows.filter((r) => r.status === "Ahead" || r.status === "On track").length;

  const STATUS: Record<string, string> = { Ahead: "pill-green", "On track": "pill-navy", "At risk": "pill-gold", Behind: "pill-red" };

  return (
    <>
      <PageHeader
        title="Market to Target"
        subtitle={scopeBuId ? "Your vertical — actual vs AOP target & full-year pace" : "Each vertical — actual vs AOP target, gap to close & full-year pace"}
      />

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
        <Stat label="Actual (YTD)" value={L(tot.actual)} tone="navy" />
        <Stat label="AOP Target" value={L(tot.target)} tone="gold" />
        <Stat label="Attainment" value={`${totAttain.toFixed(0)}%`} tone={totAttain >= pace * 100 ? "green" : "red"} sub={`pace ${(pace * 100).toFixed(0)}%`} />
        <Stat label="Gap to Close" value={L(tot.gap)} tone="red" />
        <Stat label="On Track" value={`${onTrack}/${rows.length}`} tone="green" sub={`run-rate ${totProj.toFixed(0)}% of target`} />
      </div>

      <Card>
        <CardHeader title="Vertical vs Target" tag={{ label: `${monthsElapsed}/12 months elapsed`, tone: "navy" }} />
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead>
                <tr>
                  <th>Vertical</th>
                  <th className="r">Actual (YTD)</th>
                  <th className="r">AOP Target</th>
                  <th className="r">Attainment</th>
                  <th className="r">Gap to Close</th>
                  <th className="r">Run-rate (FY)</th>
                  <th>Pace</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="font-semibold">{r.name}</td>
                    <td className="r">{L(r.actual)}</td>
                    <td className="r text-ink-subtle">{r.target > 0 ? L(r.target) : "—"}</td>
                    <td className={`r font-semibold ${r.attain >= pace * 100 ? "text-edgreen" : "text-edred"}`}>{r.target > 0 ? `${r.attain.toFixed(0)}%` : "—"}</td>
                    <td className="r">{r.gap > 0 ? L(r.gap) : "—"}</td>
                    <td className="r text-ink-subtle">{L(r.runRate)} {r.target > 0 && <span className="text-[10px]">({r.projAttain.toFixed(0)}%)</span>}</td>
                    <td>{r.target > 0 ? <span className={`pill ${STATUS[r.status]}`}>{r.status}</span> : <span className="text-ink-muted text-[11px]">no target</span>}</td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={7} className="text-center text-ink-subtle py-6">No vertical revenue or AOP target loaded yet.</td></tr>}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className="font-bold border-t-2 border-[var(--border)]">
                    <td>Total</td>
                    <td className="r">{L(tot.actual)}</td>
                    <td className="r">{L(tot.target)}</td>
                    <td className="r">{totAttain.toFixed(0)}%</td>
                    <td className="r">{L(tot.gap)}</td>
                    <td className="r">{L(tot.runRate)} ({totProj.toFixed(0)}%)</td>
                    <td></td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </CardBody>
      </Card>

      <p className="text-[11px] text-ink-muted mt-2">
        Attainment = YTD actual ÷ full-year AOP target. Pace is the share of the year elapsed ({(pace * 100).toFixed(0)}%). Run-rate
        projects the full year from the current pace; status flags Ahead / On track / At risk / Behind against the target.
      </p>

      <div className="mt-4">
        <AIInsightsCard
          page="market-to-target"
          density="wide"
          title="🤖 FINMIND Target Advisor"
          context={{
            org: "Edme Insurance Brokers Limited",
            scope: scopeBuId ? "single vertical" : "company-wide",
            months_elapsed: monthsElapsed,
            pace_pct: +(pace * 100).toFixed(0),
            attainment_pct: +totAttain.toFixed(0),
            projected_attainment_pct: +totProj.toFixed(0),
            gap_to_close_lakh: +(tot.gap / 1e5).toFixed(1),
            verticals_on_track: onTrack,
            verticals_total: rows.length,
            behind: rows.filter((r) => r.status === "Behind" || r.status === "At risk").map((r) => r.name),
            top: rows.slice(0, 3).map((r) => ({ name: r.name, attain_pct: +r.attain.toFixed(0), proj_pct: +r.projAttain.toFixed(0) })),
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
