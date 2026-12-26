"use client";

import { useMemo, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { computeFinancials, type Opening, type AopInputs } from "@/lib/aop-financials";
import EngineStatementTable from "@/components/aop/engine-statement-table";
import Money from "@/components/ui/money";

const L = (v: number | string) => <Money v={v} />;

const OPENING_FIELDS: { key: keyof Opening; label: string; group: "asset" | "liab" | "assum" | "sched"; suffix?: string }[] = [
  { key: "cash", label: "Cash & bank", group: "asset" },
  { key: "receivables", label: "Receivables (Debtors)", group: "asset" },
  { key: "other_current_assets", label: "Other current assets", group: "asset" },
  { key: "fixed_assets_net", label: "Fixed assets (net)", group: "asset" },
  { key: "financial_assets_nc", label: "Financial assets (non-current)", group: "asset" },
  { key: "goodwill", label: "Goodwill", group: "asset" },
  { key: "investments_current", label: "Investments (current)", group: "asset" },
  { key: "deferred_tax_asset_opening", label: "Deferred tax asset", group: "asset" },
  { key: "payables", label: "Payables (Creditors)", group: "liab" },
  { key: "other_current_liabilities", label: "Other current liabilities", group: "liab" },
  { key: "lease_liability_opening", label: "Lease liability", group: "liab" },
  { key: "acquisition_payable", label: "Acquisition payable", group: "liab" },
  { key: "long_term_provision", label: "Long-term provision", group: "liab" },
  { key: "other_financial_liability_nc", label: "Other fin. liab. (non-current)", group: "liab" },
  { key: "share_capital", label: "Share capital", group: "liab" },
  { key: "reserves", label: "Reserves & surplus", group: "liab" },
  { key: "receivable_days", label: "Receivable days (DSO)", group: "assum", suffix: "days" },
  { key: "payable_days", label: "Payable days (DPO)", group: "assum", suffix: "days" },
  { key: "depreciation_annual", label: "Depreciation (annual)", group: "assum" },
  { key: "capex_annual", label: "Capex (annual)", group: "assum" },
  { key: "tax_rate", label: "Tax rate", group: "assum", suffix: "%" },
  // Supporting schedules
  { key: "commission_pct", label: "Fees & commission", group: "sched", suffix: "% rev" },
  { key: "vpb_pct", label: "VPB (variable pay)", group: "sched", suffix: "% rev" },
  { key: "lease_interest_rate", label: "Lease interest rate", group: "sched", suffix: "%" },
  { key: "lease_repayment_annual", label: "Lease repayment (annual)", group: "sched" },
  { key: "deferred_tax_annual", label: "Deferred tax (annual)", group: "sched" },
  { key: "dividend_annual", label: "Dividend (annual)", group: "sched" },
  { key: "mgmt_exception_annual", label: "Exceptional items (annual)", group: "sched" },
];

export default function FinancialsClient({
  fiscalYear,
  aop,
  initialOpening,
  weights,
  canEdit,
  view = "all",
}: {
  fiscalYear: string;
  aop: AopInputs;
  initialOpening: Opening;
  weights: number[];
  canEdit: boolean;
  view?: "all" | "pl" | "bs" | "cfs";
}) {
  const [o, setO] = useState<Opening>(initialOpening);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [achievement, setAchievement] = useState(100);

  // Target-achievement scaling: revenue flexes with achievement %, cost stays at plan.
  const scaledAop = useMemo(
    () => ({ ...aop, revenue: aop.revenue * (achievement / 100) }),
    [aop, achievement]
  );
  const fin = useMemo(() => computeFinancials(scaledAop, o, weights), [scaledAop, o, weights]);

  function set(key: keyof Opening, v: number) {
    setO((prev) => ({ ...prev, [key]: v }));
    setMsg(null);
  }

  async function save() {
    setSaving(true); setMsg(null);
    const res = await fetch("/api/aop/save-opening", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fiscal_year: fiscalYear, opening: o }),
    });
    const data = await res.json();
    setSaving(false);
    setMsg(res.ok ? "✓ Opening balances saved" : `${data.error}`);
  }

  const numInp = "w-32 rounded-md border border-[var(--border)] bg-card px-2 py-1 text-[12px] text-right font-mono focus:border-navy outline-none disabled:bg-paper";
  const assets = OPENING_FIELDS.filter((f) => f.group === "asset");
  const liabs = OPENING_FIELDS.filter((f) => f.group === "liab");
  const assums = OPENING_FIELDS.filter((f) => f.group === "assum");
  const sched = OPENING_FIELDS.filter((f) => f.group === "sched");

  return (
    <div className="space-y-4">
      {/* Target achievement selector */}
      <Card>
        <CardBody className="py-3 flex items-center gap-3 flex-wrap">
          <span className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle">Target Achievement</span>
          <div className="flex gap-1 p-0.5 rounded-lg bg-navy/5">
            {[70, 80, 90, 100].map((p) => (
              <button key={p} onClick={() => setAchievement(p)}
                className={`px-3.5 py-1.5 rounded-md text-[12px] font-bold transition ${
                  achievement === p ? "bg-navy text-white shadow-soft" : "text-ink-muted hover:text-navy"
                }`}>
                {p}%
              </button>
            ))}
          </div>
          <span className="text-[11px] text-ink-subtle">or</span>
          <div className="flex items-center gap-1.5">
            <input type="number" value={achievement}
              onChange={(e) => setAchievement(Math.max(0, Math.min(200, Number(e.target.value) || 0)))}
              className="w-20 rounded-md border border-[var(--border)] bg-card px-2 py-1.5 text-[12.5px] text-right font-mono focus:border-navy outline-none" />
            <span className="text-[12px] text-ink-muted">% custom</span>
          </div>
          <span className="ml-auto text-[11px] text-ink-muted">
            Revenue varies with achievement and cost is held at AOP. All three statements update accordingly.
          </span>
        </CardBody>
      </Card>

      {/* KPI band */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <Metric label="Revenue (Brokerage)" value={L(fin.pl.revenue)} tone="green" />
        <Metric label="EBITDA" value={L(fin.pl.ebitda)} sub={`${fin.pl.ebitdaMargin.toFixed(1)}%`} tone="navy" />
        <Metric label="PAT" value={L(fin.pl.pat)} sub={`${fin.pl.patMargin.toFixed(1)}%`} tone={fin.pl.pat >= 0 ? "navy" : "red"} />
        <Metric label="Closing Cash" value={L(fin.cf.closingCash)} tone="gold" />
        <Metric label="Balance Check" value={L(fin.bs.check)} sub={Math.abs(fin.bs.check) < 1 ? "balanced" : "opening imbalance"} tone={Math.abs(fin.bs.check) < 1 ? "green" : "red"} />
      </div>

      {/* Opening balances + assumptions */}
      <Card>
        <CardHeader
          title={`Opening Balance Sheet & Assumptions (${fiscalYear})`}
          tag={{ label: canEdit ? "Finance input" : "read-only", tone: "navy" }}
          right={canEdit && (
            <button onClick={save} disabled={saving}
              className="px-4 py-1.5 rounded-lg bg-edred text-white text-[12px] font-semibold hover:bg-edred-600 disabled:opacity-60">
              {saving ? "Saving…" : "Save opening"}
            </button>
          )}
        />
        <CardBody>
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
            <OpeningGroup title="Opening Assets" fields={assets} o={o} set={set} canEdit={canEdit} numInp={numInp} />
            <OpeningGroup title="Opening Equity & Liabilities" fields={liabs} o={o} set={set} canEdit={canEdit} numInp={numInp} />
            <OpeningGroup title="Assumptions" fields={assums} o={o} set={set} canEdit={canEdit} numInp={numInp} />
            <OpeningGroup title="Schedules" fields={sched} o={o} set={set} canEdit={canEdit} numInp={numInp} />
          </div>
          {Math.abs(fin.openingImbalance) >= 1 && (
            <p className="text-[11px] text-edred mt-3">
              Opening assets and equity+liabilities differ by {L(fin.openingImbalance)}. The opening balance sheet must balance for the statements to reconcile.
            </p>
          )}
          {msg && (
            <div className={`mt-3 text-[12.5px] font-semibold rounded-lg px-4 py-2 ${msg.startsWith("✓") ? "bg-edgreen-50 text-edgreen border border-edgreen/20" : "bg-edred-50 text-edred border border-edred/20"}`}>{msg}</div>
          )}
        </CardBody>
      </Card>

      {view === "all" ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
          <Statement title="AOP P&L" rows={[
            ["Revenue (Brokerage)", fin.pl.revenue, "navy", true],
            ["Own Cost (hiring and direct)", -fin.pl.bhCost, "red"],
            ["Overhead (Mid Office and Support)", -fin.pl.overhead, "red"],
            ["EBITDA", fin.pl.ebitda, "green", true],
            ["Depreciation", -fin.pl.depreciation, "red"],
            ["EBIT", fin.pl.ebit, "navy", true],
            ["Exceptional items", -fin.pl.exceptional, "red"],
            ["PBT", fin.pl.pbt, "navy", true],
            [`Tax`, -fin.pl.totalTax, "red"],
            ["PAT", fin.pl.pat, "purple", true],
          ]} />
          <Statement title="Balance Sheet (Closing)" rows={[
            ["Cash & bank", fin.bs.cash, "navy"],
            ["Receivables", fin.bs.receivables, "navy"],
            ["Other current assets", fin.bs.otherCA, "navy"],
            ["Fixed assets (net)", fin.bs.fixedAssets, "navy"],
            ["Total Assets", fin.bs.totalAssets, "green", true],
            ["Payables", fin.bs.payables, "navy"],
            ["Other current liab.", fin.bs.otherCL, "navy"],
            ["Share capital", fin.bs.shareCapital, "navy"],
            ["Reserves & surplus", fin.bs.reserves, "navy"],
            ["Total Equity + Liab.", fin.bs.totalEquityLiab, "green", true],
          ]} />
          <Statement title="Cash Flow" rows={[
            ["Profit before tax", fin.cf.pbt, "navy"],
            ["+ Depreciation", fin.cf.depreciation, "green"],
            ["Operating Cash Flow", fin.cf.operatingCF, "navy", true],
            ["− Capex (Investing)", fin.cf.investingCF, "red"],
            ["Net Cash Flow", fin.cf.netCash, "navy", true],
            ["Closing Cash", fin.cf.closingCash, "purple", true],
          ]} />
        </div>
      ) : (
        <EngineStatementTable
          title={view === "pl" ? "AOP Profit & Loss" : view === "bs" ? "AOP Balance Sheet" : "AOP Cash Flow"}
          fyLabel={fiscalYear}
          view={view}
          fin={fin}
          opening={o}
        />
      )}

      <p className="text-[11px] text-ink-muted">
        Generated from the frozen AOP (committed brokerage and cost) plus the opening balance sheet above. Receivables and payables
        use your DSO/DPO assumptions; cash is the balancing figure. The month-on-month view phases the annual plan across the year.
      </p>
    </div>
  );
}

function OpeningGroup({ title, fields, o, set, canEdit, numInp }: {
  title: string; fields: typeof OPENING_FIELDS; o: Opening; set: (k: keyof Opening, v: number) => void; canEdit: boolean; numInp: string;
}) {
  return (
    <div>
      <div className="text-[12px] font-bold text-navy mb-2">{title}</div>
      <div className="space-y-1.5">
        {fields.map((f) => (
          <div key={f.key} className="flex items-center justify-between gap-2">
            <span className="text-[11.5px] text-ink-muted">{f.label}</span>
            <div className="flex items-center gap-1">
              <input type="number" disabled={!canEdit} className={numInp}
                value={o[f.key]} onChange={(e) => set(f.key, Number(e.target.value))} />
              {f.suffix && <span className="text-[11px] text-ink-subtle w-8">{f.suffix}</span>}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

type Tone = "navy" | "green" | "red" | "gold" | "purple";
function Statement({ title, rows }: { title: string; rows: (readonly [string, number, Tone, boolean?])[] }) {
  const color: Record<Tone, string> = { navy: "text-navy", green: "text-edgreen", red: "text-edred", gold: "text-gold", purple: "text-edpurple" };
  return (
    <Card>
      <CardHeader title={title} />
      <CardBody className="py-2">
        {rows.map(([label, value, tone, total], i) => (
          <div key={i} className={`flex items-center justify-between py-1.5 ${total ? "border-t border-[var(--border)] mt-0.5" : ""}`}>
            <span className={`text-[12px] ${total ? "font-bold text-navy" : "text-ink-muted"}`}>{label}</span>
            <span className={`font-mono text-[12.5px] ${total ? "font-bold" : ""} ${(color as any)[tone]}`}>
              {value < 0 ? "−" : ""}₹{(Math.abs(value) / 1e5).toFixed(2)} L
            </span>
          </div>
        ))}
      </CardBody>
    </Card>
  );
}

function Metric({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone: Tone }) {
  const color: Record<Tone, string> = { navy: "text-navy", green: "text-edgreen", red: "text-edred", gold: "text-gold", purple: "text-edpurple" };
  return (
    <Card>
      <CardBody className="py-3">
        <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle">{label}</div>
        <div className={`font-mono text-[18px] font-bold mt-0.5 ${color[tone]}`}>{value}</div>
        {sub && <div className="text-[11px] text-ink-muted mt-0.5">{sub}</div>}
      </CardBody>
    </Card>
  );
}
