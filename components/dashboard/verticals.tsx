"use client";

import { Card, CardHeader } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import Money from "@/components/ui/money";
import UnitName from "@/components/ui/unit-name";
import { compactLakhs, unitOf, useCurrency } from "@/lib/currency";
import { addUp, ebitda, planEbitda, share, type Totals } from "@/lib/dashboard-year";
import type { Mark } from "@/lib/marks";
import { inside, LOOKS, MEASURE, percent, REACHED, reached, toneOf, withSign, type Look, type Mode } from "@/components/dashboard/measure";
import { cn } from "@/lib/utils";

export type Row = { /** "" for amounts without a vertical. */ id: string; name: string } & Totals;
type Column = { head: string; title?: string; of: (r: Row) => React.ReactNode; className?: string; mark?: Mark };
const SHORT: Record<Look, string> = { rev: "Revenue", exp: "Cost", ebitda: "EBITDA", margin: "Margin", year: "Full year" };

/** Every vertical by the chosen figure, the largest shortfall first, with a bar that runs to the line of its AOP.
 *  Choosing one sets the page to it; the same one again goes back. */
export default function Verticals({ look, choose, year: outlook, rows, mode, period, whole, unit, pick, days }: {
  look: Look; choose: (l: Look) => void; /** There is an estimate of the full year. */ year: boolean; rows: Row[]; mode: Mode; period: string; /** What the rows add up to. */ whole: string; unit: string; pick: (id: string) => void;
  /** Ahead of the AOP, or behind it below zero. */ days: (id: string) => number | undefined;
}) {
  const cur = useCurrency(), m = MEASURE[look], year = look === "year", ahead = mode === "plan" && !year, compared = year || mode === "actual", sum: Row = { id: "", name: whole, ...addUp(rows) };
  const gap = (r: Row) => m.now(r) - m.plan(r), amount = (v: number) => (m.points ? percent(v) : <Money v={v} bare />), shown = (v: number) => (m.points ? Math.abs(v).toFixed(1) : compactLakhs(Math.abs(v), cur));
  const order = [...rows].sort((a, b) => (!compared ? (ahead ? m.plan(b) - m.plan(a) : m.now(b) - m.now(a)) : Number(b.planRev > 0) - Number(a.planRev > 0) || (m.lower ? gap(b) - gap(a) : gap(a) - gap(b))));
  const long = [sum.rev, sum.planRev].some((v) => compactLakhs(v, cur).length > 10);

  // Against the AOP a bar is the share of it that is reached. Without one it is the amount.
  const pace = (r: Row) => (r.planRev > 0 && m.plan(r) > 0 ? m.now(r) / m.plan(r) : null), size = (r: Row) => (compared ? pace(r) ?? 0 : Math.max(0, ahead ? m.plan(r) : m.now(r)));
  const most = compared ? Math.min(1.5, Math.max(1.06, ...rows.map(size))) : Math.max(...rows.map(size), 1e-9);

  const now: Column = { head: year ? "Estimate" : compared ? "Actual" : "To date", of: (r) => amount(m.now(r)), mark: year ? undefined : "act" }, plan: Column = { head: "AOP", of: (r) => (r.planRev > 0 || r.planExp > 0 ? amount(m.plan(r)) : "—"), mark: "aop" };
  const margin: Column = { head: "EBITDA margin", of: (r) => (ahead ? r.planRev > 0 : r.rev > 0) ? percent(ahead ? share(planEbitda(r), r.planRev) : share(ebitda(r), r.rev)) : "—", className: "text-ink-muted max-md:hidden" };
  const first: Column[] = !compared || m.plan(sum) <= 0 || m.points ? [] : [{ head: "% of AOP", of: (r) => { const p = pace(r); return p === null ? "—" : <b className={cn("font-semibold", reached(p, m.lower).text)}>{(p * 100).toFixed(1)}%</b>; } }];
  const rest: Column[] = !compared ? [...(ahead ? [plan] : [now, plan]), ...(m.points ? [] : [{ head: "Share", of: (r: Row) => `${share(ahead ? m.plan(r) : m.now(r), ahead ? m.plan(sum) : m.now(sum)).toFixed(1)}%`, className: "text-ink-muted max-md:hidden" }, margin])]
    : [now, { ...plan, className: "max-md:hidden" }, { head: m.points ? "Points" : "Variance", of: (r) => (r.planRev > 0 ? <b className={cn("font-semibold", toneOf(m, gap(r), shown(gap(r))))}>{m.points ? withSign(gap(r), shown(gap(r))) : <Money v={gap(r)} plus bare />}</b> : "—") },
      ...(m.points ? [{ head: "EBITDA", of: (r: Row) => <Money v={ebitda(r)} bare />, className: "text-ink-muted max-md:hidden" }, { head: "Revenue", of: (r: Row) => <Money v={r.rev} bare />, className: "text-ink-muted max-md:hidden" }] : []),
      ...(look === "rev" ? [{ head: "Days", title: "How many days the revenue earned is ahead of the AOP, or behind it", of: (r: Row) => { const d = days(r.id); return d === undefined || (!r.id && r !== sum) ? "—" : withSign(d, String(Math.round(Math.abs(d)))); }, className: "text-ink-muted max-md:hidden" }] : []),
      ...(look === "exp" ? [{ head: "% of revenue", of: (r: Row) => (r.rev > 0 ? `${share(r.exp, r.rev).toFixed(1)}%` : "—"), className: "text-ink-muted max-md:hidden" }] : m.points ? [] : [margin])];

  const line = (r: Row, c: Column) => <td key={c.head} className={cn("r !px-2 !py-[7px] last:!pr-5", c.className)}>{c.of(r)}</td>;
  const bar = (r: Row) => {
    const p = pace(r), v = size(r);
    return <td className="!px-2 !py-0 max-sm:hidden" aria-hidden><span className="relative block h-3 rounded-full bg-[var(--border-2)]"><i className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(100, Math.max(v > 0 ? 1 : 0, (v / most) * 100))}%`, background: !compared ? m.fill ?? m.tone : p === null ? "var(--text-3)" : reached(p, m.lower).fill }} />{compared && p !== null && <i className="absolute -inset-y-1 w-0.5" style={{ left: `calc(${100 / most}% - 1px)`, background: "var(--aop)" }} />}</span></td>;
  };
  return (
    <Card>
      <CardHeader title={look === "rev" && compared ? "Verticals against AOP" : `${year ? "Full-year revenue" : ahead ? `AOP ${inside(m)}` : m.name} by vertical`} right={<>
        {compared && <span className="hidden items-center gap-4 text-[12.5px] text-ink-subtle xl:flex">{REACHED.map((k) => <span key={k.name} className="flex items-center gap-1.5"><i aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: k.fill }} />{k.name}</span>)}</span>}
        <span className="text-[12.5px] text-ink-subtle">{m.points && compared ? `Per cent, and ${unitOf(cur)}` : m.points ? "Per cent" : unitOf(cur)} · {period}</span>
        <Choice<Look> label="Figure" value={look} onChange={choose} options={LOOKS.filter((l) => l !== "year" || outlook).map((l) => ({ id: l, label: SHORT[l] }))} />
      </>} />
      <div className="overflow-x-auto">
        <table className="fm-table">
          <thead>
            <tr>
              <th className="w-[17%] !pl-5 max-sm:w-[40%]">Vertical</th>
              <th data-bars className="w-[34%] !px-2 max-sm:hidden">{compared ? <span className="relative block"><span className="sr-only">Share of the AOP</span><span aria-hidden className="absolute top-0 -translate-x-1/2" style={{ left: `${100 / most}%` }}>AOP</span>&nbsp;</span> : <span className="sr-only">Compared</span>}</th>
              {[...first, ...rest].map((c) => <th key={c.head} title={c.title} className={cn("r !px-2 last:!pr-5", c.mark, c.className?.includes("max-md:hidden") && "max-md:hidden")}>{c.head}</th>)}
            </tr>
          </thead>
          <tbody>
            {order.map((r) => (
              <tr key={r.id} onClick={r.id ? () => pick(r.id) : undefined} className={cn(r.id && "cursor-pointer", r.id && unit === r.id && "bg-navy/[0.09]")}>
                <td className="!py-[7px] !pl-5 !pr-1">{r.id ? <button type="button" aria-pressed={unit === r.id} title={unit === r.id ? "Show all verticals" : `Show ${r.name} only`} className={cn("block w-full text-left text-[14px] text-ink max-sm:leading-tight", unit === r.id && "font-semibold")}><UnitName name={r.name} /></button> : <span className="text-[14px] text-ink-muted">{r.name}</span>}</td>
                {bar(r)}{[...first, ...rest].map((c) => line(r, c))}
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="border-t border-[var(--text-3)] bg-card-alt font-semibold text-ink"><td className="!py-2.5 !pl-5 !pr-1 text-[14px]">{whole}</td>{compared ? bar(sum) : <td className="max-sm:hidden" />}{[...first, ...rest].map((c) => line(sum, c))}</tr></tfoot>
        </table>
      </div>
    </Card>
  );
}
