"use client";

import Popup from "@/components/ui/popup";
import { Figure } from "@/components/ui/stat";
import { when } from "@/components/dept-costs/dept-costs-client";
import { formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import type { headings } from "@/lib/dept-costs/one-sheet";
import { cn } from "@/lib/utils";
import { ctc, headroom, makeUp, monthKeys, ofRevenue, PARTS, periodLabel, type Column, type Figures, type PayrollYear, type Row } from "@/lib/payroll/model";

const percent = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(1)}%`);

/** Behind one row: fixed and variable pay, what its P&L carries in all, and who entered it. */
export default function PayrollMakeUp({ d, f, h, row, onClose }: { d: PayrollYear; f: Figures; h: ReturnType<typeof headings>; row: Row; onClose: () => void }) {
  const cur = useCurrency(), C = (v: number) => formatCurrencyLakhs(v, cur), own = row.group === "vertical";
  const cols: { id: Column; head: string; cls: string }[] = [{ id: "aop", head: h.aop, cls: "aop" }, { id: "ytd", head: h.ytd, cls: "" }, { id: "total", head: h.total, cls: "full" }, { id: "next", head: h.next, cls: "plan" }];
  const show = (c: Column, v: number) => (c === "next" && !f.planned ? "—" : C(v)), made = Object.fromEntries(cols.map((c) => [c.id, makeUp(d, f, c.id, row)])) as Record<Column, ReturnType<typeof makeUp>>;
  const room = own ? headroom(d, f, row.id) : null, joins = d.joiners[row.id] ?? 0;
  const source = (p: string) => { const e = d.entries[p]; return f.entered(p) && e ? `Entered by ${e.by ?? "Finance"}, ${when(e.at)}${e.frozen ? `. Frozen by ${e.frozen.by ?? "Finance"}, ${when(e.frozen.at)}` : ""}` : p === d.next ? "Not entered yet" : p === d.fy ? "From the AOP in MIS, divided by the Expense Heads of the Rule Engine" : "From the ledger, divided by the Expense Heads of the Rule Engine"; };
  // Months with the same source stand together.
  const sources = [[h.aop, source(d.fy)], ...Object.entries(monthKeys(d, d.last).reduce<Record<string, string[]>>((t, k) => { (t[source(k)] ??= []).push(periodLabel(k)); return t; }, {})).map(([s, m]) => [m.length > 1 ? `${m[0]} to ${m[m.length - 1]}` : m[0], s]), [h.next, source(d.next)]];
  const line = (key: string, label: React.ReactNode, get: (c: Column) => number, strong?: boolean) => (
    <tr key={key} className={cn(strong && "sum")}><td className={cn("pin text-[13px]", strong ? "text-navy" : "text-ink")}>{label}</td>{cols.map((c) => <td key={c.id} className={cn("r whitespace-nowrap text-ink", c.cls)}>{show(c.id, get(c.id))}</td>)}</tr>
  );
  return (
    <Popup title={row.name} sub={own ? `${row.code ? `${row.code}. ` : ""}What its payroll is made of` : "Shared between the verticals by the Allocation Rules"} width="max-w-3xl" onClose={onClose}>
      <div className="max-h-[70vh] overflow-auto">
        <table className="fm-table fm-sheet">
          <thead><tr><th className="pin">Payroll</th>{cols.map((c) => <th key={c.id} className={cn("r", c.cls)}>{c.head}</th>)}</tr></thead>
          <tbody>
            {PARTS.map((p) => line(p.id, p.label, (c) => f.of[c](row.id)[p.id]))}
            {line("ctc", "Total CTC", (c) => ctc(f.of[c](row.id)), true)}
            {own && made.aop.slice(1).map((x, i) => line(x.label, <>{x.label}<span className="block text-[12px] text-ink-subtle">{percent(x.share ?? 0)} by the Allocation Rules</span></>, (c) => ctc(made[c][i + 1].pay)))}
            {own && joins > 0 && line("join", <>New joiners<span className="block text-[12px] text-ink-subtle">Entered in AOP Builder</span></>, (c) => (c === "next" ? joins : 0))}
            {own && line("all", "Payroll in its P&L", (c) => made[c].reduce((t, x) => t + ctc(x.pay), 0) + (c === "next" ? joins : 0), true)}
          </tbody>
        </table>
        {own && (
          <div className="grid gap-4 border-t border-[var(--border-2)] px-5 py-4 sm:grid-cols-3">
            <Figure label={`Own payroll to revenue, ${d.fy}`} value={percent(ofRevenue(ctc(f.of.total(row.id)), d.revenue.year[row.id]))} sub={`AOP ${percent(ofRevenue(ctc(f.of.aop(row.id)), d.revenue.aop[row.id]))}`} />
            <Figure label="Payroll headroom" value={room === null ? "—" : C(room)} tone={room !== null && room < 0 ? "red" : undefined} sub="What the revenue estimate carries at the AOP ratio, less the year's payroll" />
            <Figure label="Revenue estimate" value={C(d.revenue.year[row.id] ?? 0)} sub={`AOP ${C(d.revenue.aop[row.id] ?? 0)}`} />
          </div>
        )}
        <dl className="grid gap-x-4 gap-y-1 border-t border-[var(--border-2)] px-5 py-4 text-[12.5px] sm:grid-cols-[auto_1fr]">
          {sources.map(([k, v]) => <div key={k} className="contents"><dt className="font-medium text-ink-muted">{k}</dt><dd className="text-ink">{v}</dd></div>)}
        </dl>
      </div>
    </Popup>
  );
}
