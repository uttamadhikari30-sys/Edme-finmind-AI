"use client";

import { useRef } from "react";
import { useCurrency, formatCurrencyLakhs, compactLakhs } from "@/lib/currency";
import ExportButtons from "@/components/ui/export-buttons";
import { spanLabel, type YearMonth } from "@/lib/dashboard-year";
import { doneMonths, type MomAccount } from "@/lib/mom";
import { cn } from "@/lib/utils";

/** Twelve months of actual and AOP; `at` are the posted months, the only ones that count to date. */
type Line = { label: string; actual: number[]; aop: number[]; cost?: boolean; head?: boolean };
/** Profit after tax, estimated at a tax rate of 25%. */
const afterTax = (v: number) => (v > 0 ? v * 0.75 : v);

export default function MoMDetailedPL({ months, accounts, note }: { months: YearMonth[]; accounts: MomAccount[]; note: string }) {
  const currency = useCurrency(), tableRef = useRef<HTMLDivElement>(null);
  const at = doneMonths(months), sum = (v: number[]) => at.reduce((t, i) => t + v[i], 0);
  const total = (type: MomAccount["type"], side: "actual" | "aop") => months.map((_, i) => accounts.filter((a) => a.type === type).reduce((t, a) => t + a[side][i], 0));
  const rev = total("revenue", "actual"), exp = total("expense", "actual"), revAOP = total("revenue", "aop"), expAOP = total("expense", "aop");
  const ebitda = rev.map((v, i) => v - exp[i]), ebitdaAOP = revAOP.map((v, i) => v - expAOP[i]), margin = (r: number, e: number) => (r > 0 ? `${((e / r) * 100).toFixed(1)}%` : "—");
  const of = (type: MomAccount["type"]) => accounts.filter((a) => a.type === type).flatMap((a) => [row({ label: a.name, actual: a.actual, aop: a.aop, cost: type === "expense" }), ...(a.parts ?? []).map(part)]);
  const label = at.length ? spanLabel(months, [at[0], at[at.length - 1]]) : "no month posted yet";

  // PAT to date is taxed on the year to date as a whole.
  const row = (l: Line, toDate = sum(l.actual), aop = sum(l.aop)) => {
    const variance = toDate - aop, planned = Math.abs(aop) >= 1, good = l.cost ? variance <= 0 : variance >= 0, tone = l.head ? "text-navy" : "text-ink"; // green and red are for the variance
    return (
      <tr key={l.label} className={l.head ? "bg-bg-alt font-bold border-t border-[var(--border-2)]" : undefined}>
        <td className={cn("sticky left-0 z-10", l.head ? "bg-bg-alt text-navy text-[12px]" : "bg-card text-ink-muted")}>{l.label}</td>
        {months.map((m, i) => (
          <td key={m.label} className={cn("r font-mono", l.head && "font-bold", m.state === "done" ? tone : "text-ink-subtle")}>{m.state === "ahead" || (m.state !== "done" && !l.actual[i]) ? "—" : compactLakhs(l.actual[i], currency)}</td>
        ))}
        <td className={cn("r font-mono", l.head && "font-bold", tone)}>{formatCurrencyLakhs(toDate, currency)}</td>
        <td className="r font-mono text-ink-subtle">{planned ? formatCurrencyLakhs(aop, currency) : "—"}</td>
        <td className={cn("r font-mono", l.head && "font-bold", !planned ? "text-ink-subtle" : good ? "text-edgreen" : "text-edred")}>{planned ? `${variance > 0 ? "+" : ""}${formatCurrencyLakhs(variance, currency)}` : "—"}</td>
      </tr>
    );
  };

  /** A part of the line above it. It has no AOP of its own. */
  const part = (p: NonNullable<MomAccount["parts"]>[number]) => (
    <tr key={p.name} className="text-ink-muted">
      <td className="sticky left-0 z-10 bg-card text-[12.5px]" style={{ paddingLeft: 26 }}>{p.name}</td>
      {months.map((m, i) => <td key={m.label} className={cn("r font-mono", p.actual[i] === null && "text-ink-subtle")}>{p.actual[i] === null ? "—" : compactLakhs(p.actual[i]!, currency)}</td>)}
      <td className="r font-mono">{formatCurrencyLakhs(at.reduce((t, i) => t + (p.actual[i] ?? 0), 0), currency)}</td>
      <td className="r text-ink-subtle">—</td>
      <td className="r text-ink-subtle">—</td>
    </tr>
  );

  return (
    <div className="bg-card rounded-[14px] border border-[var(--border)] shadow-soft overflow-hidden">
      <div className="px-5 py-3.5 flex items-center gap-2.5 border-b border-[var(--border-2)]">
        <h3 className="font-serif text-[15.5px] font-bold text-navy flex-1">Month-on-Month Detailed P&amp;L</h3>
        <ExportButtons reportName="Month-on-Month Detailed P&L" containerRef={tableRef} />
      </div>
      <div ref={tableRef} className="overflow-x-auto">
        <table className="fm-table">
          <thead>
            <tr>
              <th className="sticky left-0 bg-navy z-10" style={{ minWidth: 160 }}>Metric</th>
              {months.map((m) => (
                <th key={m.label} className="r">
                  {m.label.split(" ")[0]}
                  {(m.state === "running" || m.state === "due") && <span className="block text-[11px] font-normal normal-case">{m.state === "due" ? "not posted yet" : "not complete"}</span>}
                </th>
              ))}
              <th className="r">Year to date<span className="block text-[11px] font-normal normal-case">{label}</span></th>
              <th className="r">AOP, same months</th>
              <th className="r">Variance</th>
            </tr>
          </thead>
          <tbody>
            {row({ label: "TOTAL REVENUE", actual: rev, aop: revAOP, head: true })}
            {of("revenue")}
            {row({ label: "TOTAL EXPENSE", actual: exp, aop: expAOP, cost: true, head: true })}
            {of("expense")}
            {row({ label: "EBITDA", actual: ebitda, aop: ebitdaAOP, head: true })}
            <tr>
              <td className="sticky left-0 z-10 bg-card font-semibold text-navy">EBITDA margin</td>
              {months.map((m, i) => <td key={m.label} className={cn("r font-mono font-semibold", m.state === "done" ? "text-navy" : "text-ink-subtle")}>{m.state === "ahead" ? "—" : margin(rev[i], ebitda[i])}</td>)}
              <td className="r font-mono font-semibold text-navy">{margin(sum(rev), sum(ebitda))}</td>
              <td className="r font-mono text-ink-subtle">{margin(sum(revAOP), sum(ebitdaAOP))}</td>
              <td className="r font-mono text-ink-subtle">—</td>
            </tr>
            {row({ label: "PAT (Est.)", actual: ebitda.map(afterTax), aop: ebitdaAOP.map(afterTax), head: true }, afterTax(sum(ebitda)), afterTax(sum(ebitdaAOP)))}
          </tbody>
        </table>
      </div>
      {note && <p className="border-t border-[var(--border-2)] px-5 py-3 text-[12.5px] text-ink-muted">{note}</p>}
    </div>
  );
}
