"use client";

import { AmountInput } from "@/components/ui/amount-input";
import { when } from "@/components/dept-costs/dept-costs-client";
import { MonthHeads } from "@/components/dept-costs/month-sheet";
import { RowHead, type Paste, type Type } from "@/components/payroll/year-table";
import { formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import { grouped, readAmount } from "@/lib/amount";
import { monthLabel, monthsLabel, sheetKey } from "@/lib/dept-costs/model";
import type { MonthState } from "@/lib/dept-costs/month-edit";
import { ctc, type Figures, type Part, type PayrollYear, type Row } from "@/lib/payroll/model";

const LINK = "font-sans text-[12px] font-semibold text-navy hover:underline disabled:opacity-50";

/** The actual payroll by month. A month is frozen here, and from then on its payroll is in the P&L. */
export default function PayrollMonthTable({ d, f, part, entering, type, paste, open, busy, unfreezes, freeze }: {
  d: PayrollYear; f: Figures; part: Part | "ctc"; entering: boolean; type: Type; paste: Paste; open: (r: Row) => void;
  busy: boolean; /** The CFO and the Owner. */ unfreezes: boolean; freeze: (months: number[], on: boolean) => void;
}) {
  const cur = useCurrency(), months = Array.from({ length: d.ended }, (_, i) => i + 1), edits = entering && part !== "ctc" ? part : null, show = (v: number) => (!v ? "—" : edits ? grouped(v) : formatCurrencyLakhs(v, cur));
  const at = (m: number, id: string) => { const p = f.month(m, id); return part === "ctc" ? ctc(p) : p[part]; }, total = (m: number, of = at) => d.rows.reduce((t, r) => t + of(m, r.id), 0), add = (of: (m: number) => number) => months.reduce((t, m) => t + of(m), 0);
  const entry = (m: number) => d.entries[sheetKey(d.fy, m)], state = Object.fromEntries(months.map((m) => [m, d.closed.includes(m) ? "closed" : entry(m)?.frozen ? "frozen" : "open"])) as Record<number, MonthState>;
  if (!months.length) return <p className="border-t border-[var(--border-2)] px-5 py-6 text-[13px] text-ink-muted">No month of {d.fy} has ended yet. The payroll of a month can be entered once it is over.</p>;
  return (
    <div className="overflow-x-auto border-t border-[var(--border-2)]" onPaste={(e) => edits && paste(e, (row, column, v) => { const r = d.rows[row], m = months[column], n = readAmount(v); if (r && m && n !== null && n >= 0 && v.trim() && !d.shut[sheetKey(d.fy, m)]) type(r.id, sheetKey(d.fy, m), edits, n); })}>
      <table className="fm-table fm-sheet">
        <thead><tr><th style={{ width: 92 }}>Code</th><th className="pin min-w-[150px] sm:min-w-[200px]">Charged To</th><MonthHeads fy={d.fy} months={months} state={state} width={84} open={edits ? 118 : 84} /><th className="r full" style={{ minWidth: 104 }}>{monthsLabel(d.fy, months)}</th></tr></thead>
        <tbody>
          {d.rows.map((r, i) => (
            <tr key={r.id}>
              <RowHead row={r} open={open} />
              {months.map((m, j) => (
                <td key={m} data-row={i} data-column={j} className="r whitespace-nowrap text-ink-muted">
                  {edits && !d.shut[sheetKey(d.fy, m)] ? <AmountInput label={`${monthLabel(d.fy, m)}, ${r.name}`} value={at(m, r.id)} onChange={(v) => type(r.id, sheetKey(d.fy, m), edits, v)} className="w-[108px]" /> : show(at(m, r.id))}
                </td>
              ))}
              <td className="r full whitespace-nowrap font-semibold text-ink">{show(add((m) => at(m, r.id)))}</td>
            </tr>
          ))}
          <tr className="sum text-navy"><td /><td className="pin text-[13px]">Total</td>{months.map((m) => <td key={m} className="r whitespace-nowrap">{show(total(m))}</td>)}<td className="r full whitespace-nowrap">{show(add((m) => total(m)))}</td></tr>
          {part === "ctc" && <tr className="text-ink-subtle"><td /><td className="pin text-[12.5px]">Payroll in the ledger</td>{months.map((m) => <td key={m} className="r whitespace-nowrap">{show(d.ledger[m - 1])}</td>)}<td className="r full whitespace-nowrap">{show(add((m) => d.ledger[m - 1]))}</td></tr>}
          <tr>
            <td /><td className="pin text-[12.5px] text-ink-muted">In the P&amp;L from</td>
            {months.map((m) => {
              const e = entry(m), by = e?.frozen;
              return (
                <td key={m} className="r" title={by ? `Frozen by ${by.by ?? "Finance"}, ${when(by.at)}` : e ? `Entered by ${e.by ?? "Finance"}, ${when(e.at)}` : undefined}>
                  <span className="block font-sans text-[12.5px] text-ink">{by ? "This page" : "Ledger"}</span>
                  {state[m] === "open" && e && <button type="button" disabled={busy} aria-label={`Freeze ${monthLabel(d.fy, m)}`} onClick={() => freeze([m], true)} className={LINK}>Freeze</button>}
                  {state[m] === "frozen" && unfreezes && <button type="button" disabled={busy} aria-label={`Unfreeze ${monthLabel(d.fy, m)}`} onClick={() => freeze([m], false)} className={LINK}>Unfreeze</button>}
                  {state[m] === "open" && !e && <span className="font-sans text-[12px] text-ink-subtle">Not entered</span>}
                </td>
              );
            })}
            <td className="r full font-sans text-[12.5px] text-ink-muted">{months.filter((m) => entry(m)?.frozen).length} of {months.length} frozen</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
