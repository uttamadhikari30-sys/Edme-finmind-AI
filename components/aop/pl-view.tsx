"use client";

import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import { cn } from "@/lib/utils";

export type PlView = "normal" | "paper";
/** Opens on the paper's impact when there is one: that is the plan the approvers see. */
export const firstView = (impact: number): PlView => (Math.abs(impact) >= 1 ? "paper" : "normal");

export function PlViewSelect({ value, onChange }: { value: PlView; onChange: (v: PlView) => void }) {
  return (
    <label className="flex items-center gap-2 text-[12.5px] text-ink-muted">
      P&amp;L view
      <select value={value} onChange={(e) => onChange(e.target.value as PlView)}
        className="rounded-lg border border-[var(--border)] bg-card px-3 py-1.5 text-[13px] font-semibold text-navy focus:border-navy outline-none">
        <option value="normal">Normal P&amp;L</option>
        <option value="paper">Consultation Paper Impact P&amp;L</option>
      </select>
    </label>
  );
}

export const NO_PAPER = "The saved plans have no Consultation Paper %, so there is no impact. It is filled from the paper when a plan is saved in AOP Builder.";

/** `before` is brokerage without the consultation paper and `impact` what the paper adds
 *  or takes away. null cost = Finance has not posted it yet. */
export type PlFigures = { before: number; impact: number; hiring: number; direct: number; dept: number; midOffice: number | null; support: number | null };

type Row = { label: string; v: number | null; moves?: boolean; strong?: boolean; less?: boolean };
export function plRows(f: PlFigures): Row[] {
  const cm1 = f.before - f.hiring - f.direct - f.dept, cm2 = cm1 - (f.midOffice ?? 0);
  return [
    { label: "Committed brokerage", v: f.before, moves: true, strong: true },
    { label: "Less hiring", v: f.hiring, less: true },
    { label: "Less direct cost entered by the vertical", v: f.direct, less: true },
    { label: "Less direct cost from departments", v: f.dept, less: true },
    { label: "Contribution margin 1", v: cm1, moves: true, strong: true },
    { label: "Less mid office cost", v: f.midOffice, less: true },
    { label: "Contribution margin 2", v: cm2, moves: true, strong: true },
    { label: "Less support expenses", v: f.support, less: true },
    { label: "Operating profit", v: cm2 - (f.support ?? 0), moves: true, strong: true },
  ];
}

/** The AOP P&L of one vertical: Normal, or Normal, the paper's impact, and the result. */
export default function AopPl({ title, figures, view, onView, note }: { title: string; figures: PlFigures; view: PlView; onView: (v: PlView) => void; note?: React.ReactNode }) {
  const rows = plRows(figures), paper = view === "paper", { before, impact } = figures, profit = rows[rows.length - 1].v ?? 0;
  const pct = (p: number, b: number) => (b > 0 ? `${((p / b) * 100).toFixed(1)}%` : "—");
  return (
    <Card>
      <CardHeader title={title} right={<PlViewSelect value={view} onChange={onView} />} />
      <CardBody className="p-0">
        <div className="overflow-x-auto">
          <table className="fm-table">
            <thead><tr><th>Particulars</th><th className="r">Normal P&amp;L</th>{paper && <><th className="r">Consultation Paper Impact</th><th className="r">P&amp;L after Impact</th></>}</tr></thead>
            <tbody>
              {rows.map((r) => {
                const cell = (v: number | null) => (v === null ? <span className="text-ink-subtle">Pending</span> : <Money v={v} />);
                return (
                  <tr key={r.label} className={cn(r.strong && "font-semibold")}>
                    <td className={cn("text-[13px]", r.less && "pl-7 text-ink-muted")}>{r.label}</td>
                    <td className="r">{cell(r.v)}</td>
                    {paper && <><td className="r">{r.moves && impact ? <Money v={impact} plus /> : "—"}</td><td className="r">{cell(r.v === null ? null : r.v + (r.moves ? impact : 0))}</td></>}
                  </tr>
                );
              })}
              <tr>
                <td className="text-[13px]">Operating margin</td>
                <td className="r">{pct(profit, before)}</td>
                {paper && <><td className="r">{impact && before > 0 && before + impact > 0 ? `${(((profit + impact) / (before + impact) - profit / before) * 100).toFixed(1)} pp` : "—"}</td><td className="r">{pct(profit + impact, before + impact)}</td></>}
              </tr>
            </tbody>
          </table>
        </div>
        {(note || (paper && !impact)) && <p className="px-5 py-3 text-[12.5px] text-ink-subtle">{paper && !impact ? `${NO_PAPER} ` : ""}{note}</p>}
      </CardBody>
    </Card>
  );
}
