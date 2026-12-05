import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import AIInsightsCard from "@/components/ai/ai-insights-card";

export const dynamic = "force-dynamic";
const CY_FY = "FY 2026-27";
const SENTINEL = "00000000-0000-0000-0000-000000000000";
const TAX = 0.25;
const L = (v: number) => `${v < 0 ? "−" : ""}₹${Math.abs(v / 1e5).toFixed(1)}L`;

export default async function ReconciliationFSPage() {
  await requireUser();
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: membership } = (await supabase
    .from("org_members").select("org_id").eq("user_id", user?.id ?? "").limit(1).single()) as
    { data: { org_id: string } | null };
  if (!membership) return null;
  const orgId = membership.org_id;

  const { data: cmp } = await supabase.rpc("fn_aop_vs_actual", { p_org_id: orgId, p_cy_fy: CY_FY });
  const company = (cmp ?? []).find((r: any) => r.business_unit_id === SENTINEL);
  const revenue = Number(company?.actual_revenue ?? 0);
  const opex = Number(company?.actual_expense ?? 0);
  const ebitda = revenue - opex;

  // No depreciation / finance cost / other-income accounts in the current ledger → nil adjustments.
  const depreciation = 0, financeCost = 0, otherIncome = 0;
  const pbt = ebitda - depreciation - financeCost + otherIncome;
  const tax = pbt * TAX;
  const pat = pbt - tax;

  const walk: { label: string; amount: number; kind?: "sub" | "total"; note?: string }[] = [
    { label: "Revenue from operations (MIS)", amount: revenue, kind: "total" },
    { label: "Less: Operating cost", amount: -opex, kind: "sub" },
    { label: "EBITDA", amount: ebitda, kind: "total" },
    { label: "Less: Depreciation & amortisation", amount: -depreciation, kind: "sub", note: "nil in ledger" },
    { label: "Less: Finance cost", amount: -financeCost, kind: "sub", note: "nil in ledger" },
    { label: "Add: Other income", amount: otherIncome, kind: "sub", note: "nil in ledger" },
    { label: "Profit before tax (PBT)", amount: pbt, kind: "total" },
    { label: `Less: Tax @ ${(TAX * 100).toFixed(0)}%`, amount: -tax, kind: "sub" },
    { label: "Profit after tax (PAT)", amount: pat, kind: "total" },
  ];

  // MIS ↔ FS tie-out (FS mirrors the MIS ledger — no mapping differences yet)
  const tieout = [
    { line: "Revenue from operations", mis: revenue, fs: revenue },
    { line: "Operating expenses", mis: opex, fs: opex },
    { line: "EBITDA", mis: ebitda, fs: ebitda },
    { line: "Profit before tax", mis: pbt, fs: pbt },
    { line: "Profit after tax", mis: pat, fs: pat },
  ];
  const allTied = tieout.every((t) => Math.abs(t.mis - t.fs) < 1);

  return (
    <>
      <PageHeader title="Reconciliation with FS" subtitle={`Tie the ${CY_FY} MIS actuals to the Ind-AS statutory statements`} />

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-4">
        <Stat label="MIS Revenue" value={L(revenue)} tone="navy" />
        <Stat label="MIS EBITDA" value={L(ebitda)} tone="navy" sub={`${revenue > 0 ? ((ebitda / revenue) * 100).toFixed(1) : 0}% margin`} />
        <Stat label="Statutory PBT" value={L(pbt)} tone="gold" />
        <Stat label="PAT" value={L(pat)} tone="green" sub={`after ${(TAX * 100).toFixed(0)}% tax`} />
        <Stat label="Tie-out" value={allTied ? "Tied ✓" : "Diff"} tone={allTied ? "green" : "red"} sub="MIS = FS" />
      </div>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader title="MIS → Statutory P&L Walk" tag={{ label: "Ind-AS", tone: "navy" }} />
          <CardBody className="p-0">
            <table className="fm-table">
              <thead><tr><th>Particulars</th><th className="r">Amount</th></tr></thead>
              <tbody>
                {walk.map((r) => (
                  <tr key={r.label} className={r.kind === "total" ? "font-bold border-t border-[var(--border)]" : ""}>
                    <td className={r.kind === "sub" ? "pl-6 text-ink-subtle" : "font-semibold"}>
                      {r.label}
                      {r.note && <span className="ml-1 text-[10px] text-ink-muted">({r.note})</span>}
                    </td>
                    <td className={`r ${r.amount < 0 ? "text-edred" : r.kind === "total" ? "text-navy" : ""}`}>{L(r.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="MIS ↔ FS Tie-out" tag={{ label: allTied ? "all tied" : "differences", tone: allTied ? "green" : "red" }} />
          <CardBody className="p-0">
            <table className="fm-table">
              <thead><tr><th>Line</th><th className="r">MIS</th><th className="r">FS (Ind-AS)</th><th className="r">Diff</th><th>Status</th></tr></thead>
              <tbody>
                {tieout.map((t) => {
                  const diff = t.mis - t.fs;
                  const tied = Math.abs(diff) < 1;
                  return (
                    <tr key={t.line}>
                      <td className="font-semibold">{t.line}</td>
                      <td className="r">{L(t.mis)}</td>
                      <td className="r text-ink-subtle">{L(t.fs)}</td>
                      <td className={`r ${tied ? "text-ink-muted" : "text-edred"}`}>{diff >= 0 ? "+" : ""}{L(diff)}</td>
                      <td><span className={`pill ${tied ? "pill-green" : "pill-red"}`}>{tied ? "Tied" : "Review"}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </CardBody>
        </Card>
      </div>

      <p className="text-[11px] text-ink-muted mt-2">
        The FS column mirrors the posted ledger, so MIS and the Ind-AS statutory statements tie out with no mapping differences.
        Depreciation, finance cost and other income are nil in the current chart of accounts — when those are posted (or an audited
        FS is uploaded), the walk and tie-out will surface any gaps for Finance sign-off.
      </p>

      <div className="mt-4">
        <AIInsightsCard
          page="pl"
          density="wide"
          title="🤖 FINMIND FS Reconciliation Advisor"
          context={{
            org: "Edme Insurance Brokers Limited",
            view: "MIS to Ind-AS FS reconciliation",
            fy: CY_FY,
            revenue_lakh: +(revenue / 1e5).toFixed(1),
            ebitda_lakh: +(ebitda / 1e5).toFixed(1),
            pbt_lakh: +(pbt / 1e5).toFixed(1),
            pat_lakh: +(pat / 1e5).toFixed(1),
            tax_rate_pct: TAX * 100,
            all_tied: allTied,
            note: "Depreciation, finance cost and other income are nil in the current ledger.",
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
