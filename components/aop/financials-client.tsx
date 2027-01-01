"use client";

import { useMemo, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PercentInput } from "@/components/ui/amount-input";
import { grouped, readAmount } from "@/lib/amount";
import { computeFinancials, type Opening, type AopInputs } from "@/lib/aop-financials";
import type { AopSummary } from "@/lib/aop/summary";
import { beforeCost } from "@/lib/aop/status";
import EngineStatementTable from "@/components/aop/engine-statement-table";
import Choice from "@/components/ui/choice";
import Money from "@/components/ui/money";
import Stat, { Stats } from "@/components/ui/stat";
import { firstView, NO_PAPER, PlViewSelect } from "@/components/aop/pl-view";
import { useUnsaved } from "@/lib/ui/unsaved";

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
  monthNote,
  aop,
  paper = 0,
  initialOpening,
  weights,
  joiners,
  uncosted,
  canEdit,
  version,
  view,
}: {
  fiscalYear: string;
  /** How revenue and cost fall over the months, in words. */
  monthNote: string;
  aop: AopInputs;
  /** Part of revenue that comes from the consultation paper. */
  paper?: number;
  initialOpening: Opening;
  /** Revenue and new hiring by month. */
  weights: number[]; joiners: number[];
  /** Plans still without mid office and support cost. */
  uncosted: number;
  canEdit: boolean;
  version: AopSummary["version"];
  view: "pl" | "bs" | "cfs";
}) {
  const [o, setO] = useState<Opening>(initialOpening);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useUnsaved(dirty);
  const [achievement, setAchievement] = useState(100);

  // Target-achievement scaling: revenue flexes with achievement %, cost stays at plan.
  const after = useMemo(() => computeFinancials({ ...aop, revenue: aop.revenue * (achievement / 100) }, o, fiscalYear, weights, joiners), [aop, achievement, o, fiscalYear, weights, joiners]);
  // The same plan without the consultation paper. Only the P&L page offers it.
  const before = useMemo(() => computeFinancials({ ...aop, revenue: (aop.revenue - paper) * (achievement / 100) }, o, fiscalYear, weights, joiners), [aop, paper, achievement, o, fiscalYear, weights, joiners]);
  const [plView, setPlView] = useState(firstView(paper));
  const showPaper = view === "pl" && plView === "paper", fin = view === "pl" && plView === "normal" ? before : after;

  function set(key: keyof Opening, v: number) {
    setO((prev) => ({ ...prev, [key]: v }));
    setDirty(true); setMsg(null);
  }

  async function save() {
    setSaving(true); setMsg(null);
    try {
      const res = await fetch("/api/aop/save-opening", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fiscal_year: fiscalYear, opening: o }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok) setDirty(false);
      setMsg(res.ok ? { ok: true, text: "The opening balance sheet and assumptions are saved." } : { ok: false, text: data?.error ?? "The opening balance sheet could not be saved. Please try again." });
    } catch {
      setMsg({ ok: false, text: "There is no connection. Your entries are still on this page. Please save again." });
    } finally {
      setSaving(false);
    }
  }

  const assets = OPENING_FIELDS.filter((f) => f.group === "asset");
  const liabs = OPENING_FIELDS.filter((f) => f.group === "liab");
  const assums = OPENING_FIELDS.filter((f) => f.group === "assum");
  const sched = OPENING_FIELDS.filter((f) => f.group === "sched");

  return (
    <div className="space-y-4">
      {/* Target achievement selector */}
      <Card>
        <CardBody className="py-3 flex items-center gap-3 flex-wrap">
          {view === "pl" && <PlViewSelect value={plView} onChange={setPlView} />}
          <span className="text-[12.5px] font-medium text-ink-muted">Target Achievement</span>
          <Choice label="Target Achievement" value={String(achievement)} options={["70", "80", "90", "100"].map((p) => ({ id: p, label: `${p}%` }))} onChange={(p) => setAchievement(Number(p))} />
          <span className="text-[12px] text-ink-subtle">or</span>
          <div className="flex items-center gap-1.5">
            <PercentInput label="Target achievement, percent" value={achievement} onChange={setAchievement} max={200} />
            <span className="text-[12.5px] text-ink-muted">% custom</span>
          </div>
          <span className="ml-auto text-[12px] text-ink-muted">
            Revenue varies with achievement and cost is held at AOP. All three statements update accordingly.
          </span>
        </CardBody>
      </Card>

      {/* KPI band */}
      <Stats>
        <Stat label="Revenue (brokerage)" value={L(fin.pl.revenue)} />
        <Stat label="EBITDA" value={L(fin.pl.ebitda)} sub={<>{fin.pl.ebitdaMargin.toFixed(1)}% margin{uncosted > 0 && <span className="block">{beforeCost(uncosted)}</span>}</>} />
        <Stat label="PAT" value={L(fin.pl.pat)} sub={`${fin.pl.patMargin.toFixed(1)}% margin`} tone={fin.pl.pat < 0 ? "red" : undefined} />
        <Stat label="Closing cash" value={L(fin.cf.closingCash)} />
        <Stat label="Balance check" value={L(fin.bs.check)} sub={Math.abs(fin.bs.check) < 1 ? "Assets equal equity and liabilities" : "The opening balances differ"} tone={Math.abs(fin.bs.check) < 1 ? undefined : "red"} />
      </Stats>

      {showPaper && (
        <Card>
          <CardHeader title={`Consultation Paper Impact (${fiscalYear})`} />
          <CardBody className="p-0">
            <div className="overflow-x-auto">
              <table className="fm-table">
                <thead><tr><th>Particulars</th><th className="r">Normal P&amp;L</th><th className="r">Consultation Paper Impact</th><th className="r">P&amp;L after Impact</th></tr></thead>
                <tbody>
                  {([["Revenue", "revenue"], ["EBITDA", "ebitda"], ["Profit before tax", "pbt"], ["Tax", "totalTax"], ["Profit after tax", "pat"]] as const).map(([label, k]) => (
                    <tr key={k} className={k === "totalTax" ? "" : "font-semibold"}>
                      <td>{label}</td><td className="r">{L(before.pl[k])}</td><td className="r">{paper ? <Money v={after.pl[k] - before.pl[k]} plus /> : "—"}</td><td className="r">{L(after.pl[k])}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!paper && <p className="px-5 py-3 text-[12.5px] text-ink-subtle">{NO_PAPER}</p>}
          </CardBody>
        </Card>
      )}

      <EngineStatementTable
        title={view === "pl" ? "AOP P&L (Statutory)" : view === "bs" ? "AOP Balance Sheet" : "AOP Cash Flow"}
        fyLabel={fiscalYear}
        view={view}
        fin={fin}
        before={showPaper && paper ? before : undefined}
        opening={o}
      />

      {/* Opening balances + assumptions */}
      <Card>
        <CardHeader
          title={`Opening Balance Sheet & Assumptions (${fiscalYear})`}
          tag={{ label: canEdit ? "Entered by Finance" : "View only" }}
          right={canEdit && (
            <button onClick={save} disabled={saving || !dirty}
              className="px-4 py-1.5 rounded-lg bg-navy text-white text-[12.5px] font-semibold hover:bg-navy-800 disabled:opacity-60">
              {saving ? "Saving…" : "Save"}
            </button>
          )}
        />
        <CardBody>
          {version !== "draft" && <p className="mb-3 text-[12.5px] text-ink-muted">The AOP is {version === "approved" ? "approved by the Board" : "frozen"}, so these figures cannot be changed. Board Review can reopen it.</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-6">
            <OpeningGroup title="Opening Assets" fields={assets} o={o} set={set} canEdit={canEdit} />
            <OpeningGroup title="Opening Equity & Liabilities" fields={liabs} o={o} set={set} canEdit={canEdit} />
            <OpeningGroup title="Assumptions" fields={assums} o={o} set={set} canEdit={canEdit} />
            <OpeningGroup title="Schedules" fields={sched} o={o} set={set} canEdit={canEdit} />
          </div>
          {Math.abs(fin.openingImbalance) >= 1 && (
            <p className="text-[12px] text-edred mt-3">
              Opening assets differ from opening equity and liabilities by {L(fin.openingImbalance)}. The statements balance once this difference is nil.
            </p>
          )}
          {msg && (
            <div role="status" className={`mt-3 text-[12.5px] font-semibold rounded-lg px-4 py-2 ${msg.ok ? "bg-edgreen-50 text-edgreen border border-edgreen/20" : "bg-edred-50 text-edred border border-edred/20"}`}>{msg.text}</div>
          )}
        </CardBody>
      </Card>

      <p className="text-[12px] text-ink-muted">
        Prepared from {version === "approved" ? "the approved AOP" : version === "frozen" ? "the frozen AOP" : "the plans entered so far (the AOP is still open for entry)"} and the opening balance sheet above.
        Receivables and payables follow the days entered, and cash is the balancing figure. {monthNote}
        {after.pl.commission + after.pl.vpb > 0 && <> EBITDA here is after fees and commission and variable pay of {L(after.pl.commission + after.pl.vpb)} from the schedules, which Board Review does not include.</>}
      </p>
    </div>
  );
}

function OpeningGroup({ title, fields, o, set, canEdit }: {
  title: string; fields: typeof OPENING_FIELDS; o: Opening; set: (k: keyof Opening, v: number) => void; canEdit: boolean;
}) {
  return (
    <div>
      <div className="text-[12.5px] font-semibold text-ink mb-2">{title}</div>
      <div className="space-y-1.5">
        {fields.map((f) => (
          <div key={f.key} className="flex items-center justify-between gap-2">
            <span className="text-[12px] text-ink-muted">{f.label}</span>
            {f.suffix ? (
              <div className="flex items-center gap-1">
                <PercentInput label={`${f.label}, ${f.suffix}`} value={o[f.key]} onChange={(v) => set(f.key, v)} disabled={!canEdit} max={f.suffix === "days" ? 365 : 100} className="py-1 text-[12.5px]" />
                <span className="text-[12px] text-ink-subtle w-8">{f.suffix}</span>
              </div>
            ) : (
              <SignedAmount label={f.label} value={o[f.key]} onChange={(v) => set(f.key, v)} disabled={!canEdit} />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/** An amount in rupees that may be negative: accumulated losses, or a deferred tax credit. */
function SignedAmount({ label, value, onChange, disabled }: { label: string; value: number; onChange: (v: number) => void; disabled: boolean }) {
  const [text, setText] = useState<string | null>(null), bad = text !== null && readAmount(text) === null;
  return (
    <input inputMode="decimal" autoComplete="off" aria-label={label} aria-invalid={bad || undefined} title="In rupees. You can also type 45 L or 2.5 cr" placeholder="0" disabled={disabled}
      value={text ?? (value ? grouped(value) : "")} onFocus={(e) => { const box = e.currentTarget, whole = value ? String(value) : ""; setText(whole); requestAnimationFrame(() => box.value === whole && box.select()); }}
      onChange={(e) => { setText(e.target.value); const v = readAmount(e.target.value); if (v !== null) onChange(v); }} onBlur={() => setText(null)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      className={`w-32 rounded-md border bg-card px-2 py-1 text-[12.5px] text-right font-mono text-ink focus:border-navy outline-none disabled:opacity-60 ${bad ? "border-edred" : "border-[var(--border)]"}`} />
  );
}
