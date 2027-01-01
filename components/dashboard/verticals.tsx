"use client";

import { Card, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import { compactLakhs, unitOf, useCurrency } from "@/lib/currency";
import { addUp, ebitda, planEbitda, share, type Totals } from "@/lib/dashboard-year";
import { inside, MEASURE, percent, toneOf, withSign, type Look, type Mode } from "@/components/dashboard/measure";
import { cn } from "@/lib/utils";

export type Row = { /** "" for amounts without a vertical. */ id: string; name: string } & Totals;
type Column = { head: string; title?: string; of: (r: Row) => React.ReactNode; className?: string };

/** Every vertical in one table by the chosen figure, the largest shortfall first. Choosing one sets the page to it; the same one again goes back. */
export default function Verticals({ look, rows, mode, period, whole, unit, pick, days }: {
  look: Look; rows: Row[]; mode: Mode; period: string; /** What the rows add up to. */ whole: string; unit: string; pick: (id: string) => void;
  /** Ahead of the AOP, or behind it below zero. */ days: (id: string) => number | undefined;
}) {
  const cur = useCurrency(), m = MEASURE[look], year = look === "year", ahead = mode === "plan" && !year, compared = year || mode === "actual", sum: Row = { id: "", name: whole, ...addUp(rows) };
  const gap = (r: Row) => m.now(r) - m.plan(r), amount = (v: number) => (m.points ? percent(v) : <Money v={v} bare />), shown = (v: number) => (m.points ? Math.abs(v).toFixed(1) : compactLakhs(Math.abs(v), cur));
  const order = [...rows].sort((a, b) => (!compared ? (ahead ? m.plan(b) - m.plan(a) : m.now(b) - m.now(a)) : Number(b.planRev > 0) - Number(a.planRev > 0) || (m.lower ? gap(b) - gap(a) : gap(a) - gap(b))));
  const size = (r: Row) => Math.abs(compared ? (r.planRev > 0 ? gap(r) : 0) : ahead ? m.plan(r) : m.now(r)), most = Math.max(...rows.map(size), 1e-9), long = [sum.rev, sum.planRev].some((v) => compactLakhs(v, cur).length > 10);

  const now: Column = { head: year ? "Estimate" : compared ? "Actual" : "To date", of: (r) => amount(m.now(r)) }, plan: Column = { head: "AOP", of: (r) => (r.planRev > 0 || r.planExp > 0 ? amount(m.plan(r)) : "—"), className: "text-ink-muted" };
  const margin: Column = { head: "EBITDA margin", of: (r) => (ahead ? r.planRev > 0 : r.rev > 0) ? percent(ahead ? share(planEbitda(r), r.planRev) : share(ebitda(r), r.rev)) : "—", className: "text-ink-muted max-sm:hidden" };
  const before: Column[] = !compared ? (ahead ? [plan] : [now, plan]) : [now, plan, { head: m.points ? "Points" : "Variance", of: (r) => (r.planRev > 0 ? <b className={cn("font-semibold", toneOf(m, gap(r), shown(gap(r))))}>{m.points ? withSign(gap(r), shown(gap(r))) : <Money v={gap(r)} plus bare />}</b> : "—") }];
  const after: Column[] = m.points && compared ? [{ head: "EBITDA", of: (r) => <Money v={ebitda(r)} bare />, className: "text-ink-muted" }, { head: "Revenue", of: (r) => <Money v={r.rev} bare />, className: "text-ink-muted max-sm:hidden" }]
    : !compared ? [...(m.points ? [] : [{ head: "Share", of: (r: Row) => `${share(ahead ? m.plan(r) : m.now(r), ahead ? m.plan(sum) : m.now(sum)).toFixed(1)}%`, className: "text-ink-muted" }]), ...(m.points ? [] : [margin])]
    : [{ head: "% of AOP", of: (r) => (m.plan(r) > 0 ? share(m.now(r), m.plan(r)).toFixed(1) : "—"), className: "text-ink-muted max-sm:!pr-4" },
      ...(look === "rev" ? [{ head: "Days", title: "How many days the revenue earned is ahead of the AOP, or behind it", of: (r: Row) => { const d = days(r.id); return d === undefined || (!r.id && r !== sum) ? "—" : withSign(d, String(Math.round(Math.abs(d)))); }, className: "text-ink-muted max-sm:hidden" }] : []),
      look === "exp" ? { head: "% of revenue", of: (r) => (r.rev > 0 ? `${share(r.exp, r.rev).toFixed(1)}%` : "—"), className: "text-ink-muted max-sm:hidden" } : margin];

  const cell = "r !px-1 !py-[3px] last:!pr-5 sm:!px-1.5", line = (r: Row, c: Column) => <td key={c.head} className={cn(cell, c.className)}>{c.of(r)}</td>;
  return (
    <Card className="flex h-full flex-col">
      <CardHeader title={look === "rev" && compared ? "Verticals against AOP" : `${year ? "Full-year revenue" : ahead ? `AOP ${inside(m)}` : m.name} by vertical`} right={<span className="text-[12.5px] text-ink-subtle">{m.points && compared ? `Per cent, and ${unitOf(cur)}` : m.points ? "Per cent" : unitOf(cur)} · {period}</span>} />
      <div className="min-h-0 flex-1 overflow-x-auto">
        <table className={cn("fm-table", !long && "table-fixed", rows.length > 9 && "h-full")}>
          <thead>
            <tr>
              <th className={cn("!py-1.5 !pl-5 !pr-1", !long && "w-[34%] sm:w-[26%]")}>Vertical</th>
              {before.map((c) => <th key={c.head} className="r !px-1 !py-1.5 sm:!px-1.5">{c.head}</th>)}
              {!long && <th className="!px-1.5 !py-1.5 max-sm:hidden"><span className="sr-only">Compared</span></th>}
              {after.map((c) => <th key={c.head} title={c.title} className={cn("r !whitespace-normal !px-1.5 !py-1.5 leading-tight last:!pr-5", c.className?.includes("max-sm:hidden") ? "max-sm:hidden" : "max-sm:!pr-4")}>{c.head}</th>)}
            </tr>
          </thead>
          <tbody>
            {order.map((r) => (
              <tr key={r.id} onClick={r.id ? () => pick(r.id) : undefined} className={cn(r.id && "cursor-pointer", r.id && unit === r.id && "bg-navy/[0.09]")}>
                <td className="!py-[3px] !pl-5 !pr-1">{r.id ? <button type="button" aria-pressed={unit === r.id} title={unit === r.id ? "Show all verticals" : `Show ${r.name} only`} className={cn("block w-full text-left text-[13.5px] text-ink max-sm:leading-tight sm:truncate", unit === r.id && "font-semibold")}>{r.name}</button> : <span className="text-[13.5px] text-ink-muted">{r.name}</span>}</td>
                {before.map((c) => line(r, c))}
                {!long && <td className="!px-1.5 !py-[3px] max-sm:hidden" aria-hidden><i className="block h-[6px]" style={{ width: `${Math.max(size(r) > 0 ? 2.5 : 0, (size(r) / most) * 100)}%`, background: !compared ? "var(--actual)" : (m.lower ? gap(r) <= 0 : gap(r) >= 0) ? "var(--green)" : "var(--red)", opacity: compared ? 0.8 : 1 }} /></td>}
                {after.map((c) => line(r, c))}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-[var(--text-3)] font-semibold text-ink">
              <td className="!py-1.5 !pl-5 !pr-1 text-[13.5px]">{whole}</td>
              {before.map((c) => line(sum, c))}
              {!long && <td className="max-sm:hidden" />}
              {after.map((c) => line(sum, c))}
            </tr>
          </tfoot>
        </table>
      </div>
    </Card>
  );
}
