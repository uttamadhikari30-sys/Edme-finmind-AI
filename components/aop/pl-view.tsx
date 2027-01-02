"use client";

import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import Pick from "@/components/ui/pick";
import { cn } from "@/lib/utils";

export type PlView = "normal" | "paper";
/** Opens on the paper's impact when there is one: that is the plan the approvers see. */
export const firstView = (impact: number): PlView => (Math.abs(impact) >= 1 ? "paper" : "normal");

export function PlViewSelect({ value, onChange }: { value: PlView; onChange: (v: PlView) => void }) {
  return (
    <Pick label="P&L view" value={value} onChange={(v) => onChange(v as PlView)} className="max-w-[300px]">
      <option value="normal">Normal P&amp;L</option>
      <option value="paper">Consultation Paper Impact P&amp;L</option>
    </Pick>
  );
}

export const NO_PAPER = "The saved plans have no Consultation Paper %, so there is no impact. It is filled from the paper when a plan is saved in AOP Builder.";

/** `before` is brokerage without the consultation paper and `impact` what the paper adds
 *  or takes away. `fees` are the distribution fees of Retail on both together. `team` is the payroll Finance entered for the present team. null cost = Finance has not posted it yet. */
export type PlFigures = { before: number; impact: number; fees?: number; team: number; hiring: number; direct: number; dept: number; midOffice: number | null; support: number | null };

type Row = { label: string; v: number | null; /** What the paper changes in it. */ by?: number; strong?: boolean; less?: boolean };
export function plRows(f: PlFigures): Row[] {
  // The fees follow the brokerage, so the paper moves them as well.
  const { fees = 0, impact } = f, whole = f.before + impact, paid = whole > 0 ? (fees * f.before) / whole : 0, moved = fees - paid, by = impact - moved;
  const net = f.before - paid, cm1 = net - f.team - f.hiring - f.direct - f.dept, cm2 = f.midOffice === null ? null : cm1 - f.midOffice;
  return [
    { label: "Committed brokerage", v: f.before, by: impact, strong: true },
    ...(fees ? [{ label: "Less distribution fees", v: paid, by: moved, less: true }, { label: "Net Revenue after Distribution Fees", v: net, by, strong: true }] : []),
    ...(f.team ? [{ label: "Less payroll of the present team", v: f.team, less: true }] : []),
    { label: f.team ? "Less new hiring" : "Less hiring", v: f.hiring, less: true },
    { label: "Less direct cost entered by the vertical", v: f.direct, less: true },
    { label: "Less direct cost from departments", v: f.dept, less: true },
    { label: "Contribution Margin 1", v: cm1, by, strong: true },
    { label: "Less mid office cost", v: f.midOffice, less: true },
    { label: "Contribution Margin 2", v: cm2, by, strong: true },
    { label: "Less support expenses", v: f.support, less: true },
    { label: "EBITDA", v: cm2 === null || f.support === null ? null : cm2 - f.support, by, strong: true },
  ];
}

/** The AOP P&L of one vertical: Normal, or Normal, the paper's impact, and the result. */
export default function AopPl({ title, figures, view, onView, note }: { title: string; figures: PlFigures; view: PlView; onView: (v: PlView) => void; note?: React.ReactNode }) {
  const rows = plRows(figures), paper = view === "paper", { before, impact } = figures, { v: ebitda, by = 0 } = rows[rows.length - 1];
  const pending = <span className="text-ink-subtle">Pending</span>, pct = (p: number | null, b: number) => (p === null ? pending : b > 0 ? `${((p / b) * 100).toFixed(1)}%` : "—");
  return (
    <Card>
      <CardHeader title={title} right={<PlViewSelect value={view} onChange={onView} />} />
      <CardBody className="p-0">
        <div className="overflow-x-auto">
          <table className="fm-table">
            <thead><tr><th>Particulars</th><th className="r">Normal P&amp;L</th>{paper && <><th className="r">Consultation Paper Impact</th><th className="r">P&amp;L after Impact</th></>}</tr></thead>
            <tbody>
              {rows.map((r) => {
                const cell = (v: number | null) => (v === null ? pending : <Money v={v} />);
                return (
                  <tr key={r.label} className={cn(r.strong && "font-semibold")}>
                    <td className={cn("text-[13px]", r.less && "!pl-7 text-ink-muted")}>{r.label}</td>
                    <td className="r">{cell(r.v)}</td>
                    {paper && <><td className="r">{r.by && r.v !== null ? <Money v={r.by} plus /> : "—"}</td><td className="r">{cell(r.v === null ? null : r.v + (r.by ?? 0))}</td></>}
                  </tr>
                );
              })}
              <tr>
                <td className="text-[13px]">EBITDA margin</td>
                <td className="r">{pct(ebitda, before)}</td>
                {paper && <><td className="r">{ebitda !== null && impact && before > 0 && before + impact > 0 ? `${(((ebitda + by) / (before + impact) - ebitda / before) * 100).toFixed(1)} points` : "—"}</td><td className="r">{pct(ebitda === null ? null : ebitda + by, before + impact)}</td></>}
              </tr>
            </tbody>
          </table>
        </div>
        {(note || (paper && !impact)) && <p className="px-5 py-3 text-[12.5px] text-ink-subtle">{paper && !impact ? `${NO_PAPER} ` : ""}{note}</p>}
      </CardBody>
    </Card>
  );
}
