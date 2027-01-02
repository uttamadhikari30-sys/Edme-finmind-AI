"use client";

import { AmountInput } from "@/components/ui/amount-input";
import { Increase } from "@/components/dept-costs/cost-sheet";
import type { Entering } from "@/components/payroll/payroll-client";
import { formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import { readAmount } from "@/lib/amount";
import { cn } from "@/lib/utils";
import type { headings } from "@/lib/dept-costs/one-sheet";
import { ctc, headroom, ofRevenue, PARTS, restKey, type Column, type Figures, type Part, type Pay, type PayrollYear, type Row } from "@/lib/payroll/model";

export type Type = (id: string, column: string, part: Part, v: number) => void;
export type Paste = (e: React.ClipboardEvent, put: (row: number, column: number, v: string) => void) => void;
const percent = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(1)}%`);

/** The code of a vertical, and its name, which opens what its payroll is made of. */
export function RowHead({ row, open }: { row: Row; open: (r: Row) => void }) {
  return (
    <>
      <td className="whitespace-nowrap font-mono text-[12.5px] text-ink-muted">{row.code}</td>
      <td className="pin"><button type="button" onClick={() => open(row)} className="text-left text-[13px] leading-snug text-ink hover:text-navy hover:underline">{row.name}</button>{row.group !== "vertical" && <span className="block text-[12px] text-ink-subtle">Shared by the Allocation Rules</span>}</td>
    </>
  );
}

/** Every vertical in one row: this year's AOP, the actual to date, the year's total and next year's AOP. A column opens into fixed
 *  pay, variable pay and their total. Without `planning` it is this year alone, measured against its AOP. */
export default function PayrollYearTable({ d, f, h, planning, split, entering, type, paste, open }: {
  d: PayrollYear; f: Figures; h: ReturnType<typeof headings>; planning: boolean; /** Fixed and variable pay beside the total CTC. */ split: boolean; entering: Entering | null; type: Type; paste: Paste; open: (r: Row) => void;
}) {
  const cur = useCurrency(), C = (v: number) => formatCurrencyLakhs(v, cur);
  const cols: { id: Column; head: string; cls: string; to: string }[] = [
    { id: "aop", head: h.aop, cls: "aop", to: d.fy }, { id: "ytd", head: h.ytd, cls: "", to: "ytd" }, ...(entering === "rest" ? [{ id: "rest" as const, head: h.rest, cls: "", to: restKey(d.fy) }] : []),
    { id: "total", head: h.total, cls: "full", to: "" }, ...(planning ? [{ id: "next" as const, head: h.next, cls: "plan", to: d.next }] : []),
  ];
  /** Next year's AOP against this year, or this year against its AOP. */
  const moved = (next: number, year: number, aop: number) => (planning ? f.planned && next : year + aop) ? <Increase now={planning ? next : year} was={planning ? year : aop} show={C} /> : <span className="text-ink-subtle">—</span>;
  const wide = (c: Column) => (entering ? c === entering : split), known = (c: Column) => c !== "next" || f.planned;
  const cells = (c: (typeof cols)[number], p: Pay, row?: Row, i?: number) => {
    const edits = entering === c.id && row, show = (v: number) => (known(c.id) ? C(v) : "—");
    return (
      <>
        {wide(c.id) && PARTS.map((x, j) => (
          <td key={x.id} data-row={i} data-column={j} className={cn("r whitespace-nowrap text-ink-muted", c.cls)}>{edits ? <AmountInput label={`${c.head}, ${x.label}, ${row.name}`} value={p[x.id]} onChange={(v) => type(row.id, c.to, x.id, v)} className="w-[128px]" /> : show(p[x.id])}</td>
        ))}
        <td className={cn("r whitespace-nowrap text-ink", c.cls, (c.id === "total" || c.id === "next" || wide(c.id)) && "font-semibold")}>{show(ctc(p))}</td>
      </>
    );
  };
  const tail = (next: number, year: number, aop: number, id: string) => {
    const at = ofRevenue(year, d.revenue.year[id]), plan = ofRevenue(aop, d.revenue.aop[id]), room = id || year ? headroom(d, f, id) : null;
    return (
      <>
        <td className="r whitespace-nowrap">{moved(next, year, aop)}</td>
        <td className={cn("r whitespace-nowrap", room !== null && room < 0 ? "text-edred" : "text-ink")}>{percent(at)}<span className="block text-[12px] text-ink-subtle">AOP {percent(plan)}</span></td>
      </>
    );
  };
  return (
    <div className="overflow-x-auto border-t border-[var(--border-2)]" onPaste={(e) => entering && paste(e, (row, column, v) => { const r = d.rows[row], p = PARTS[column], n = readAmount(v), c = cols.find((x) => x.id === entering); if (r && p && c && n !== null && n >= 0 && v.trim()) type(r.id, c.to, p.id, n); })}>
      <table className={cn("fm-table fm-sheet", (split || entering) && "fm-split")}>
        <thead>
          <tr>
            <th style={{ width: 92 }}>Code</th><th className="pin min-w-[150px] sm:min-w-[200px]">Charged To</th>
            {cols.map((c) => [...(wide(c.id) ? PARTS : []), { id: "ctc", label: "Total CTC" }].map((x) => <th key={c.id + x.id} className={cn("r", c.cls)}>{c.head}{wide(c.id) && <span className="block text-[12px] font-semibold text-ink-muted">{x.label}</span>}</th>))}
            <th className="r" title={planning ? `Against ${h.total}` : `${h.total} less ${h.aop}`}>{planning ? h.up : "Against AOP"}</th><th className="r" title={`Total ${d.fy} against the revenue estimate of the year`}>Payroll to Revenue</th>
          </tr>
        </thead>
        <tbody>
          {d.rows.map((r, i) => (
            <tr key={r.id}>
              <RowHead row={r} open={open} />
              {cols.map((c) => <Cells key={c.id}>{cells(c, f.of[c.id](r.id), r, i)}</Cells>)}
              {r.group === "vertical" ? tail(ctc(f.of.next(r.id)), ctc(f.of.total(r.id)), ctc(f.of.aop(r.id)), r.id)
                : <><td className="r whitespace-nowrap">{moved(ctc(f.of.next(r.id)), ctc(f.of.total(r.id)), ctc(f.of.aop(r.id)))}</td><td className="r text-ink">{percent(ofRevenue(ctc(f.of.total(r.id)), d.revenue.year[""]))}<span className="block text-[12px] text-ink-subtle">AOP {percent(ofRevenue(ctc(f.of.aop(r.id)), d.revenue.aop[""]))}</span></td></>}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td /><td className="pin text-[13px] text-ink">Total</td>
            {cols.map((c) => <Cells key={c.id}>{cells(c, f.sum(c.id))}</Cells>)}
            {tail(ctc(f.sum("next")), ctc(f.sum("total")), ctc(f.sum("aop")), "")}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
const Cells = ({ children }: { children: React.ReactNode }) => <>{children}</>;
