"use client";

import { useMemo, useRef, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { useRouter } from "next/navigation";
import { parseCSV, pick, num, downloadText } from "@/lib/csv";
import { useUnsaved } from "@/lib/ui/unsaved";
import Money from "@/components/ui/money";
import { formatCurrencyLakhs } from "@/lib/currency";
import AopPl, { firstView, type PlView } from "@/components/aop/pl-view";
import { deptStatus, sumCost, type PlanCost } from "@/lib/aop/plan-costs";
import { deptLabel } from "@/lib/dept-costs/model";

export type CostLine = {
  category: "hiring" | "direct";
  label: string;
  headcount: number;
  ctc_fixed: number;
  ctc_variable: number;
  ctc_annual: number; // = ctc_fixed + ctc_variable (per head total CTC)
  amount: number;
};

const L = (v: number | string) => <Money v={v} />;

function blankHiring(): CostLine {
  return { category: "hiring", label: "", headcount: 1, ctc_fixed: 0, ctc_variable: 0, ctc_annual: 0, amount: 0 };
}
function blankDirect(): CostLine {
  return { category: "direct", label: "", headcount: 0, ctc_fixed: 0, ctc_variable: 0, ctc_annual: 0, amount: 0 };
}

export default function CostPlannerClient({
  fiscalYear,
  businessUnitId,
  verticalName,
  committedBrokerage,
  paperImpact,
  deptCosts,
  midOffice,
  support,
  overheadFrozen,
  initialLines,
  canEdit = true,
}: {
  fiscalYear: string;
  businessUnitId?: string;
  verticalName: string;
  committedBrokerage: number;
  /** Part of committed brokerage that comes from the consultation paper. */
  paperImpact: number;
  /** Entered by departments and marked direct to this vertical. */
  deptCosts: PlanCost[];
  midOffice: number;
  support: number;
  overheadFrozen: boolean;
  initialLines: CostLine[];
  canEdit?: boolean;
}) {
  const [lines, setLines] = useState<CostLine[]>(
    initialLines.length || !canEdit ? initialLines : [blankHiring()]
  );
  const [saved, setSaved] = useState(lines);
  const router = useRouter();
  useUnsaved(lines !== saved);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  function update(i: number, patch: Partial<CostLine>) {
    setLines((ls) =>
      ls.map((l, idx) => {
        if (idx !== i) return l;
        const next = { ...l, ...patch };
        if (next.category === "hiring") {
          next.ctc_annual = (next.ctc_fixed || 0) + (next.ctc_variable || 0);
          next.amount = (next.headcount || 0) * next.ctc_annual;
        }
        return next;
      })
    );
    setMsg(null);
  }
  function addLine(l: CostLine) { setLines((ls) => [...ls, l]); setMsg(null); }
  function removeLine(i: number) { setLines((ls) => ls.filter((_, idx) => idx !== i)); setMsg(null); }

  const totals = useMemo(() => {
    let hiring = 0, direct = 0, heads = 0;
    lines.forEach((l) => {
      if (l.category === "hiring") { hiring += l.amount; heads += l.headcount || 0; }
      else direct += l.amount;
    });
    return { hiring, direct, heads };
  }, [lines]);
  const deptTotal = sumCost(deptCosts), [view, setView] = useState<PlView | null>(null);

  // ---- CSV upload (Cost plan) --------------------------------------------
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  function downloadTemplate() {
    const header = "Category,Label,Headcount,Fixed,Variable,Amount";
    const sample = [
      "hiring,Relationship Manager,2,700000,200000,",
      "hiring,Ops Executive,1,500000,100000,",
      "direct,Branch rent,,,,1200000",
      "direct,Travel,,,,350000",
    ].join("\n");
    downloadText(
      "aop-cost-template.csv",
      `${header}\n${sample}\n\n# Category: hiring | direct\n# hiring: Cost = Headcount x (Fixed + Variable CTC), leave Amount blank. direct: fill Amount.\n# Legacy single-column 'CTC' is still read as Fixed if Fixed/Variable are absent.`
    );
  }

  function handleUpload(file: File) {
    setUploading(true);
    setMsg(null);
    file.text().then((text) => {
      try {
        const rows = parseCSV(text);
        const imported: CostLine[] = [];
        rows.forEach((r) => {
          const cat = pick(r, "category").toLowerCase();
          if (cat !== "hiring" && cat !== "direct") return;
          const headcount = num(pick(r, "headcount", "count")) || 0;
          const fixed =
            num(pick(r, "fixed", "fixed ctc", "ctc_fixed")) ||
            num(pick(r, "ctc", "ctc_annual", "annual ctc")) ||
            0;
          const variable = num(pick(r, "variable", "variable ctc", "ctc_variable")) || 0;
          const ctc = fixed + variable;
          const amount = cat === "hiring" ? headcount * ctc : num(pick(r, "amount")) || 0;
          imported.push({
            category: cat,
            label: pick(r, "label", "head", "cost head"),
            headcount,
            ctc_fixed: cat === "hiring" ? fixed : 0,
            ctc_variable: cat === "hiring" ? variable : 0,
            ctc_annual: ctc,
            amount,
          });
        });
        if (!imported.length) { setMsg("No valid hiring or direct cost rows were found."); return; }
        setLines((ls) => [...ls.filter((l) => l.label || l.amount || l.headcount), ...imported]);
        setMsg(`✓ Imported ${imported.length} cost line${imported.length === 1 ? "" : "s"}. Select Save cost plan to retain them`);
      } catch (e: any) {
        setMsg(`${e?.message ?? "The file could not be read"}`);
      } finally {
        setUploading(false);
        if (fileRef.current) fileRef.current.value = "";
      }
    });
  }

  async function save() {
    const sent = lines;
    setSaving(true);
    setMsg(null);
    const res = await fetch("/api/aop/save-costs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fiscal_year: fiscalYear, business_unit_id: businessUnitId, lines }),
    });
    const data = await res.json().catch(() => ({ error: "The server did not respond. Please try again." }));
    setSaving(false);
    if (res.ok) { setSaved(sent); router.refresh(); }
    setMsg(res.ok ? `✓ Saved. Hiring and direct cost entered: ${formatCurrencyLakhs(Number(data.total_cost))}` : `${data.error}`);
  }

  const inp = "w-full rounded-md border border-[var(--border)] bg-card px-2 py-1 text-[12px] focus:border-navy outline-none";
  const numInp = "num-plain w-24 rounded-md border border-[var(--border)] bg-card px-2 py-1 text-[12px] text-right font-mono focus:border-navy outline-none";

  const hiring = lines.map((l, i) => ({ l, i })).filter((x) => x.l.category === "hiring");
  const direct = lines.map((l, i) => ({ l, i })).filter((x) => x.l.category === "direct");

  return (
    <div className="space-y-4">
      {/* Mid Office and Support show once Finance has frozen them. */}
      <AopPl
        title={`${verticalName} — AOP P&L (${fiscalYear})`}
        view={view ?? firstView(paperImpact)} onView={setView}
        figures={{ before: committedBrokerage - paperImpact, impact: paperImpact, hiring: totals.hiring, direct: totals.direct, dept: deptTotal, midOffice: overheadFrozen ? midOffice : null, support: overheadFrozen ? support : null }}
        note={overheadFrozen ? undefined : "Operating profit is before mid office cost and support expenses until Finance freezes them."}
      />

      <Card>
        <CardHeader
          title={`${verticalName} — ${canEdit ? "Own Cost Plan" : "Cost Plan"} (${fiscalYear})`}
          tag={{ label: `${totals.heads} new hires`, tone: "navy" }}
          right={
            canEdit ? (
              <div className="flex items-center gap-2">
                <input ref={fileRef} type="file" accept=".csv,text/csv" className="hidden"
                  onChange={(e) => { const f = e.target.files?.[0]; if (f) handleUpload(f); }} />
                <button onClick={downloadTemplate}
                  className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] text-ink-muted text-[12px] font-semibold hover:bg-bg-alt"
                  title="Download CSV template">Template</button>
                <button onClick={() => fileRef.current?.click()} disabled={uploading}
                  className="px-3 py-1.5 rounded-lg border border-navy/30 text-navy text-[12px] font-semibold hover:bg-navy/5 disabled:opacity-60">
                  {uploading ? "Importing…" : "Upload CSV"}
                </button>
                <button onClick={save} disabled={saving}
                  className="px-4 py-1.5 rounded-lg bg-edred text-white text-[12px] font-semibold hover:bg-edred-600 disabled:opacity-60">
                  {saving ? "Saving…" : "Save cost plan"}
                </button>
              </div>
            ) : (
              <span className="pill pill-navy">View only</span>
            )
          }
        />
        <CardBody className="space-y-5">
          {/* Hiring */}
          <Section title="New Hiring" subtitle="Headcount × (Fixed + Variable CTC)" total={L(totals.hiring)} onAdd={() => addLine(blankHiring())} canAdd={canEdit}>
            <table className="fm-table">
              <thead>
                <tr>
                  <th>Role / Label</th>
                  <th className="r">Headcount</th>
                  <th className="r">Fixed CTC</th>
                  <th className="r">Variable CTC</th>
                  <th className="r">Total CTC</th>
                  <th className="r">Cost</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {hiring.map(({ l, i }) => (
                  <tr key={i}>
                    <td><input className={inp} placeholder="e.g. Relationship Manager" value={l.label} disabled={!canEdit}
                      onChange={(e) => update(i, { label: e.target.value })} /></td>
                    <td className="r"><input type="number" className={numInp} value={l.headcount} disabled={!canEdit}
                      onChange={(e) => update(i, { headcount: Number(e.target.value) })} /></td>
                    <td className="r"><input type="number" className={numInp} value={l.ctc_fixed} disabled={!canEdit}
                      onChange={(e) => update(i, { ctc_fixed: Number(e.target.value) })} /></td>
                    <td className="r"><input type="number" className={numInp} value={l.ctc_variable} disabled={!canEdit}
                      onChange={(e) => update(i, { ctc_variable: Number(e.target.value) })} /></td>
                    <td className="r font-mono text-ink-muted">{L(l.ctc_annual)}</td>
                    <td className="r font-semibold font-mono text-edred">{L(l.amount)}</td>
                    <td className="r">{canEdit && <RemoveBtn onClick={() => removeLine(i)} />}</td>
                  </tr>
                ))}
                {hiring.length === 0 && <EmptyRow cols={7} text="No new hiring planned." />}
              </tbody>
            </table>
          </Section>

          {/* Direct costs */}
          <Section title="Direct Costs" subtitle="Rent, travel, utilities and other costs for the vertical" total={L(totals.direct)} onAdd={() => addLine(blankDirect())} canAdd={canEdit}>
            <table className="fm-table">
              <thead><tr><th>Cost Head</th><th className="r">Annual Amount</th><th></th></tr></thead>
              <tbody>
                {direct.map(({ l, i }) => (
                  <tr key={i}>
                    <td><input className={inp} placeholder="e.g. Branch rent, Travel" value={l.label} disabled={!canEdit}
                      onChange={(e) => update(i, { label: e.target.value })} /></td>
                    <td className="r"><input type="number" className={numInp} value={l.amount} disabled={!canEdit}
                      onChange={(e) => update(i, { amount: Number(e.target.value) })} /></td>
                    <td className="r">{canEdit && <RemoveBtn onClick={() => removeLine(i)} />}</td>
                  </tr>
                ))}
                {direct.length === 0 && <EmptyRow cols={3} text="No direct costs entered." />}
              </tbody>
            </table>
          </Section>

          <Section title="Direct Costs from Departments" subtitle="Added as soon as a department marks a cost direct to this vertical. Only the department can change it" total={L(deptTotal)} onAdd={() => {}} canAdd={false}>
            <table className="fm-table">
              <thead><tr><th>Department</th><th>Vendor</th><th>Expense Head</th><th>Approval</th><th className="r">Annual Amount</th></tr></thead>
              <tbody>
                {deptCosts.map((c, i) => (
                  <tr key={i}>
                    <td className="font-semibold">{deptLabel(c.dept!.id)}</td>
                    <td>{c.dept!.vendor ?? "—"}</td>
                    <td className="text-ink-muted">{c.dept!.head ?? "Detail opens after the department's head approves"}</td>
                    <td><span className={`pill ${c.dept!.status === "approved" ? "pill-green" : "pill-gold"}`}>{deptStatus(c.dept!.id, c.dept!.status)}</span></td>
                    <td className="r font-semibold font-mono">{L(c.amount)}</td>
                  </tr>
                ))}
                {deptCosts.length === 0 && <EmptyRow cols={5} text="No department has marked a cost direct to this vertical." />}
              </tbody>
            </table>
          </Section>
        </CardBody>
      </Card>

      {msg && (
        <div className={`text-[12.5px] font-semibold rounded-lg px-4 py-2.5 ${
          msg.startsWith("✓") ? "bg-edgreen-50 text-edgreen border border-edgreen/20" : "bg-edred-50 text-edred border border-edred/20"
        }`}>{msg}</div>
      )}
      <p className="text-[11px] text-ink-muted">
        {canEdit ? <>
        Enter your vertical's own costs: new hiring (head count × CTC) and direct costs such as rent and travel. Leave out anything a
        department has already charged to you above. <b>Mid office and support</b> cost is set and frozen by Finance.
        </> : <>The Business Head enters these costs. Finance adds mid-office and support cost after the plan is submitted.</>}
      </p>
    </div>
  );
}

function Section({ title, subtitle, total, onAdd, canAdd = true, children }: {
  title: string; subtitle: string; total: React.ReactNode; onAdd: () => void; canAdd?: boolean; children: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex items-end justify-between mb-2">
        <div>
          <div className="text-[13px] font-bold text-navy">{title}</div>
          <div className="text-[11px] text-ink-muted">{subtitle}</div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-[12px] font-mono font-semibold text-ink">{total}</div>
          {canAdd && (
            <button onClick={onAdd} className="px-2.5 py-1 rounded-md border border-navy/30 text-navy text-[11px] font-semibold hover:bg-navy/5">+ Add</button>
          )}
        </div>
      </div>
      {children}
    </div>
  );
}

function RemoveBtn({ onClick }: { onClick: () => void }) {
  return <button onClick={onClick} className="text-ink-subtle hover:text-edred text-[14px] leading-none px-1" title="Remove">×</button>;
}
function EmptyRow({ cols, text }: { cols: number; text: string }) {
  return <tr><td colSpan={cols} className="text-center text-ink-subtle py-4 text-[12px]">{text}</td></tr>;
}
