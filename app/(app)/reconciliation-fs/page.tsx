import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import Money from "@/components/ui/money";
import NoMonthYet from "@/components/ui/no-month-yet";
import Stat, { Stats } from "@/components/ui/stat";
import { loadPerformance } from "@/lib/performance";

export const dynamic = "force-dynamic";
const TAX = 0.25;
const L = (v: number | string) => <Money v={v} />;

export default async function ReconciliationFSPage() {
  await requireUser();
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: membership, error: unread } = (await supabase
    .from("org_members").select("org_id").eq("user_id", user?.id ?? "").limit(1).maybeSingle()) as { data: { org_id: string } | null; error: any };
  if (unread) throw unread;
  if (!membership) return null;
  const orgId = membership.org_id;

  const perf = await loadPerformance(supabase, orgId);
  if (!perf.months) return <NoMonthYet title="MIS to Statutory" subtitle={`From the MIS result to profit after tax, ${perf.fy}`} body="The reconciliation starts from the months that have their revenue and cost posted." />;
  const { revenue, expense: opex } = perf.company;
  const ebitda = revenue - opex;

  // The statutory result is that of the ledger; in a frozen month the MIS has the cost that was entered instead, and it
  // takes off the distribution fees of Retail before they are posted.
  const frozen = perf.frozen.filter((k) => k.months.length).map((k) => ({ pay: k.pay, more: k.ledger - k.entered })), booked = frozen.reduce((t, k) => t + k.more, 0);
  // No depreciation / finance cost / other-income accounts in the current ledger → nil adjustments.
  const depreciation = 0, financeCost = 0, otherIncome = 0;
  const fees = perf.fees.added - perf.fees.replaced;
  const pbt = ebitda - booked + fees - depreciation - financeCost + otherIncome;
  const tax = Math.max(0, pbt) * TAX;
  const pat = pbt - tax;

  const walk: { label: string; amount: number; kind?: "sub" | "total"; note?: string }[] = [
    { label: "Revenue from operations (MIS)", amount: revenue, kind: "total" },
    ...(perf.fees.total ? [{ label: "Less: Distribution fees", amount: -perf.fees.total, kind: "sub" as const }] : []),
    { label: "Less: Operating cost", amount: -(opex - perf.fees.total), kind: "sub" },
    { label: "EBITDA", amount: ebitda, kind: "total" },
    ...frozen.map(({ pay, more }) => ({ label: more < 0 ? `Add: ${pay ? "Payroll" : "Department cost"} not posted in the ledger` : `Less: ${pay ? "Payroll in the ledger, not on Payroll Cost" : "Non payroll cost in the ledger, not on the department sheets"}`, amount: -more, kind: "sub" as const })),
    ...(Math.abs(fees) >= 1 ? [{ label: "Add: Distribution fees by the Rule Engine, not posted in the ledger", amount: fees, kind: "sub" as const }] : []),
    { label: "Less: Depreciation & amortisation", amount: -depreciation, kind: "sub", note: "nil in ledger" },
    { label: "Less: Finance cost", amount: -financeCost, kind: "sub", note: "nil in ledger" },
    { label: "Add: Other income", amount: otherIncome, kind: "sub", note: "nil in ledger" },
    { label: "Profit before tax (PBT)", amount: pbt, kind: "total" },
    { label: `Less: Tax @ ${(TAX * 100).toFixed(0)}%`, amount: -tax, kind: "sub" },
    { label: "Profit after tax (PAT)", amount: pat, kind: "total" },
  ];

  const diff = perf.ledger.debits - perf.ledger.credits;
  const checks = [
    { label: "Ledger balances", detail: <>Debits {L(perf.ledger.debits)}, credits {L(perf.ledger.credits)}</>, ok: Math.abs(diff) < 1, bad: <>Difference of {L(diff)}</> },
    { label: "All revenue has a vertical", detail: "The vertical P&Ls reconcile to the company P&L", ok: Math.abs(perf.unallocated.revenue) < 1, bad: <>{L(perf.unallocated.revenue)} has none</> },
    { label: "All cost has a vertical", detail: "Common cost remains here until it is allocated", ok: Math.abs(perf.unallocated.expense) < 1, bad: <>{L(perf.unallocated.expense)} is not allocated</> },
  ];
  const passed = checks.filter((c) => c.ok).length;

  return (
    <>
      <PageHeader title="MIS to Statutory" subtitle={`From the MIS result to profit after tax, ${perf.label}`} />

      <Stats className="mb-4">
        <Stat label="MIS Revenue" value={L(revenue)} />
        <Stat label="MIS EBITDA" value={L(ebitda)} sub={`${revenue > 0 ? ((ebitda / revenue) * 100).toFixed(1) : 0}% margin`} />
        <Stat label="Statutory PBT" value={L(pbt)} />
        <Stat label="PAT" value={L(pat)} sub={`after ${(TAX * 100).toFixed(0)}% tax`} />
        <Stat label="Checks passed" value={`${passed} of ${checks.length}`} />
      </Stats>

      <div className="grid lg:grid-cols-2 gap-4">
        <Card>
          <CardHeader title="From MIS to Statutory P&L" tag={{ label: "Ind-AS" }} />
          <CardBody className="p-0">
            <table className="fm-table">
              <thead><tr><th>Particulars</th><th className="r">Amount</th></tr></thead>
              <tbody>
                {walk.map((r) => (
                  <tr key={r.label} className={r.kind === "total" ? "font-bold border-t border-[var(--border)]" : ""}>
                    <td className={r.kind === "sub" ? "!pl-7 text-ink-subtle" : "font-semibold"}>
                      {r.label}
                      {r.note && <span className="ml-1 text-[12px] text-ink-muted">({r.note})</span>}
                    </td>
                    <td className={`r ${r.kind === "total" && r.amount < 0 ? "text-edred" : "text-ink"}`}>{L(r.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Checks on the ledger" />
          <CardBody className="p-0">
            <table className="fm-table">
              <tbody>
                {checks.map((c) => (
                  <tr key={c.label}>
                    <td><div className="font-semibold">{c.label}</div><div className="text-[12px] text-ink-subtle">{c.detail}</div></td>
                    <td className="r"><span className={`pill ${c.ok ? "pill-green" : "pill-gold"}`}>{c.ok ? "Passed" : c.bad}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardBody>
        </Card>
      </div>

      <p className="text-[12px] text-ink-muted mt-2">
        This is the statutory P&amp;L worked out from the MIS ledger, with tax estimated at {(TAX * 100).toFixed(0)}%. It is not compared with the audited
        financial statements, because those are not in the system. Depreciation, finance cost and other income are nil in the chart of accounts.
      </p>

      <div className="mt-4">
        <AIInsightsCard
          page="pl"
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            view: "MIS to Ind-AS FS reconciliation",
            fy: perf.fy,
            revenue_lakh: +(revenue / 1e5).toFixed(1),
            ebitda_lakh: +(ebitda / 1e5).toFixed(1),
            pbt_lakh: +(pbt / 1e5).toFixed(1),
            pat_lakh: +(pat / 1e5).toFixed(1),
            tax_rate_pct: TAX * 100,
            checks_passed: `${passed} of ${checks.length}`,
            note: "Depreciation, finance cost and other income are nil in the current ledger.",
          }}
        />
      </div>
    </>
  );
}

