"use client";

import { useState } from "react";
import Money from "@/components/ui/money";
import UnitName from "@/components/ui/unit-name";
import { Lines } from "@/components/dashboard/margin";
import { inside, MEASURE, percent, reached, toneOf, withSign, type Mode } from "@/components/dashboard/measure";
import { TONES } from "@/components/dashboard/mixes";
import { Bars } from "@/components/dashboard/months";
import { byPolicy, largest, OTHERS, type By, type Figure, type Form, type Part } from "@/lib/board";
import { compactLakhs, formatCurrencyLakhs, unitOf, useCurrency } from "@/lib/currency";
import { addUp, share, type Totals, type YearMonth } from "@/lib/dashboard-year";
import { cn } from "@/lib/utils";

export type Drawn = {
  list: Part[]; figure: Figure; by: By; form: Form; /** With the AOP beside it. */ aop: boolean; top: number; mode: Mode; months: YearMonth[]; /** Months that have ended. */ done: number; /** A month of the chosen period. */ on: (i: number) => boolean;
  /** What the lines are, such as Vertical. */ head: string; /** Opens a line. */ open?: (p: Part) => void; /** The line the page is set to. */ chosen?: string; /** Sets the page to a month. */ pick?: (i: number, extend?: boolean) => void;
};
/** The colour of a figure as an area. */
export const areaOf = (figure: Figure) => (figure === "rev" ? "var(--actual)" : MEASURE[figure].fill ?? MEASURE[figure].tone);

/** The parts of one figure in the chosen form: by month as columns or a line, otherwise as a ranking, as shares of the
 *  whole or as a table. */
export default function Plot(d: Drawn) {
  return d.by === "month" && d.form !== "table" ? <ByMonth {...d} /> : d.form === "share" ? <Shares {...d} /> : d.form === "table" ? <Columns {...d} /> : <Ranking {...d} />;
}

/** What a line says: the actual, or the AOP while the months have not commenced; and whether the two are compared. */
function reading({ list, figure, by, aop, mode }: Drawn) {
  const m = MEASURE[figure], ahead = mode === "plan" && !byPolicy(by) && by !== "month", main = (t: Totals) => (ahead ? m.plan(t) : m.now(t));
  return { m, ahead, main, compared: aop && !byPolicy(by) && !ahead && (by === "month" || mode === "actual"), sum: addUp(list.map((p) => p.t)) };
}
const isOn = (d: Drawn, p: Part) => !!d.chosen && d.chosen === p.key && "bg-navy/[0.09] font-semibold";
const opens = (d: Drawn, p: Part) => d.open && p.key && !p.key.startsWith("|") ? () => d.open!(p) : undefined;

function Name({ p, open }: { p: Part; open?: () => void }) {
  return open ? <button type="button" onClick={(e) => { e.stopPropagation(); open(); }} className="block w-full text-left hover:text-navy max-sm:leading-tight sm:truncate" title={`Show the detail of ${p.name}`}><UnitName name={p.name} /></button> : <span className="block max-sm:leading-tight sm:truncate" title={p.name}><UnitName name={p.name} /></span>;
}
/** The share of the AOP that is reached, or the points to it. */
function Against({ figure, t }: { figure: Figure; t: Totals }) {
  const m = MEASURE[figure], now = m.now(t), plan = m.plan(t);
  if (m.points) { const gap = now - plan, text = Math.abs(gap).toFixed(1); return t.planRev > 0 && t.rev > 0 ? <b className={cn("font-semibold", toneOf(m, gap, text))}>{withSign(gap, text)}</b> : <>—</>; }
  return plan > 0 ? <b className={cn("font-semibold", reached(now / plan, m.lower).text)}>{share(now, plan).toFixed(1)}%</b> : <>—</>;
}

function Ranking(d: Drawn) {
  const { m, main, compared, sum } = reading(d), rows = largest(d.list, main, d.top), alone = rows.filter((p) => p.key !== OTHERS), fill = areaOf(d.figure);
  const ends = alone.flatMap((p) => [main(p.t), compared ? m.plan(p.t) : 0]), high = Math.max(0, ...ends), low = Math.max(0, ...ends.map((v) => -v)), all = high + low || 1, zero = (low / all) * 100, whole = main(sum);
  const amount = (v: number) => (m.points ? percent(v) : <Money v={v} bare />);
  return (
    <table className="w-full flex-1 text-[13.5px] text-ink">
      <tbody>
        {rows.map((p) => {
          const v = main(p.t), w = (Math.abs(v) / all) * 100, open = opens(d, p);
          return (
            <tr key={p.key} onClick={open} className={cn("border-b border-[var(--border-2)]", open && "cursor-pointer hover:bg-navy/[0.04]", isOn(d, p))}>
              <td className="w-[38%] max-w-0 py-1.5 pl-5 pr-3"><Name p={p} open={open} /></td>
              <td className="w-[36%] py-1.5" aria-hidden><span className="relative block h-3">
                {p.key !== OTHERS && <i className="absolute inset-y-0 rounded-full" style={{ left: `${v < 0 ? zero - w : zero}%`, width: `max(2px, ${w}%)`, background: v < 0 ? "var(--red)" : fill }} />}
                {compared && p.key !== OTHERS && m.plan(p.t) !== 0 && <i className="absolute -inset-y-1 w-0.5" style={{ left: `calc(${zero + (m.plan(p.t) / all) * 100}% - 1px)`, background: "var(--aop)", boxShadow: "0 0 0 1px rgb(var(--surface-rgb))" }} />}
              </span></td>
              <td className="whitespace-nowrap py-1.5 pl-3 text-right font-mono font-medium">{amount(v)}</td>
              <td className="whitespace-nowrap py-1.5 pl-3 pr-5 text-right font-mono text-ink-subtle">{compared ? <Against figure={d.figure} t={p.t} /> : m.points || whole <= 0 ? "" : `${share(v, whole).toFixed(0)}%`}</td>
            </tr>
          );
        })}
      </tbody>
      <tfoot><tr className="font-semibold"><td className="py-2 pl-5" colSpan={2}>{m.points ? "All together" : "Total"}</td><td className="whitespace-nowrap py-2 pl-3 text-right font-mono">{amount(whole)}</td><td className="whitespace-nowrap py-2 pl-3 pr-5 text-right font-mono">{compared ? <Against figure={d.figure} t={sum} /> : m.points || whole <= 0 ? "" : "100%"}</td></tr></tfoot>
    </table>
  );
}

function Shares(d: Drawn) {
  const cur = useCurrency(), { main } = reading(d), rows = largest(d.list.filter((p) => main(p.t) > 0), main, Math.min(d.top || 5, 5)), total = rows.reduce((t, p) => t + main(p.t), 0), R = 41, round = 2 * Math.PI * R;
  let at = 0;
  const tone = (p: Part, i: number) => (p.key === OTHERS ? "var(--text-3)" : TONES[i % TONES.length]);
  return (
    <div className="flex flex-1 flex-wrap items-center gap-x-7 gap-y-4 px-5 py-4">
      <span className="relative mx-auto block h-[172px] w-[172px] flex-none">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" aria-hidden>
          {rows.map((p, i) => { const part = (main(p.t) / total) * round, from = at; at += part; return <circle key={p.key} cx="50" cy="50" r={R} fill="none" stroke={tone(p, i)} strokeWidth="13" strokeDasharray={`${Math.max(0.4, part - (rows.length > 1 ? 1.1 : 0))} ${round}`} strokeDashoffset={-from}><title>{`${p.name}: ${share(main(p.t), total).toFixed(1)}%`}</title></circle>; })}
        </svg>
        <span className="absolute inset-0 grid place-content-center text-center"><b className="font-mono text-[19px] font-semibold leading-tight text-ink"><Money v={total} bare /></b><span className="text-[12.5px] text-ink-subtle">{unitOf(cur)}</span></span>
      </span>
      <table className="min-w-[220px] flex-1 text-[13.5px] text-ink"><tbody>
        {rows.map((p, i) => {
          const open = opens(d, p);
          return (
            <tr key={p.key} onClick={open} className={cn("border-b border-[var(--border-2)] last:border-0", open && "cursor-pointer hover:bg-navy/[0.04]", isOn(d, p))}>
              <td className="w-4 py-2 pr-2"><i aria-hidden className="block h-2.5 w-2.5 rounded-[3px]" style={{ background: tone(p, i) }} /></td>
              <td className="w-full max-w-0 py-2 pr-3"><Name p={p} open={open} /></td>
              <td className="whitespace-nowrap py-2 text-right font-mono font-medium"><Money v={main(p.t)} bare /></td>
              <td className="whitespace-nowrap py-2 pl-3 text-right font-mono text-ink-subtle">{share(main(p.t), total).toFixed(1)}%</td>
            </tr>
          );
        })}
      </tbody></table>
    </div>
  );
}

/** The same figures in columns: what is actual, the AOP, and the variance between them. */
function Columns(d: Drawn) {
  const cur = useCurrency(), { m, ahead, compared, sum } = reading(d), rows = d.by === "month" ? d.list : largest(d.list, ahead ? m.plan : m.now, d.top), amount = (v: number) => (m.points ? percent(v) : <Money v={v} bare />), plans = d.aop && !byPolicy(d.by);
  const cells = (t: Totals, i?: number) => {
    const open = d.by === "month" && i !== undefined && i >= d.done && !t.rev && !t.exp, gap = m.now(t) - m.plan(t), text = m.points ? Math.abs(gap).toFixed(1) : compactLakhs(Math.abs(gap), cur), set = compared && !open && (i === undefined || d.by !== "month" || i < d.done) && (m.points ? t.planRev > 0 && t.rev > 0 : m.plan(t) !== 0);
    return <>
      {!ahead && <td className="r font-semibold">{open ? "—" : amount(m.now(t))}</td>}
      {(plans || ahead) && <td className="r">{amount(m.plan(t))}</td>}
      {compared && <><td className="r">{set ? <span className={toneOf(m, gap, text)}>{m.points ? withSign(gap, text) : <Money v={gap} plus bare />}</span> : "—"}</td>{!m.points && <td className="r max-sm:hidden">{set ? <Against figure={d.figure} t={t} /> : "—"}</td>}</>}
    </>;
  };
  // Months to come have an AOP and nothing beside it, so the total compares the months that have ended.
  const ended = d.by === "month" ? addUp(d.list.slice(0, d.done).map((p) => p.t)) : sum;
  return (
    <div className="flex-1 overflow-x-auto">
      <table className="fm-table">
        <thead><tr><th className="!pl-5">{d.head}</th>{!ahead && <th className="r act">Actual</th>}{(plans || ahead) && <th className="r aop">AOP</th>}{compared && <><th className="r">{m.points ? "Points" : "Variance"}</th>{!m.points && <th className="r max-sm:hidden">% of AOP</th>}</>}</tr></thead>
        <tbody>{rows.map((p, i) => { const open = opens(d, p); return <tr key={p.key} onClick={open} className={cn(open && "cursor-pointer", isOn(d, p))}><td className="max-w-[280px] !pl-5 text-ink"><Name p={p} open={open} /></td>{cells(p.t, i)}</tr>; })}</tbody>
        <tfoot><tr className="font-semibold"><td className="!pl-5">{d.by === "month" ? "Months ended" : m.points ? "All together" : "Total"}</td>{cells(ended)}</tr></tfoot>
      </table>
    </div>
  );
}

function ByMonth(d: Drawn) {
  const cur = useCurrency(), { m, compared } = reading(d), [peek, setPeek] = useState<number | null>(null), t = d.list.map((p) => p.t), tone = areaOf(d.figure);
  const text = (v: number) => (m.points ? percent(v) : formatCurrencyLakhs(v, cur)), brief = (v: number) => (m.points ? Math.abs(v).toFixed(1) : compactLakhs(Math.abs(v), cur));
  const now = t.map((x, i) => (m.points ? (x.rev > 0 ? m.now(x) : null) : i < d.done || x.rev !== 0 || x.exp !== 0 ? m.now(x) : null)), plan = t.map((x) => (compared && (m.points ? x.planRev > 0 : m.plan(x) !== 0) ? m.plan(x) : null));
  const gap = (i: number) => (i < d.done && now[i] !== null && plan[i] !== null ? now[i]! - plan[i]! : null), apart = (v: number) => withSign(v, m.points ? `${Math.abs(v).toFixed(1)} points` : formatCurrencyLakhs(Math.abs(v), cur));
  const tell = (i: number) => `${d.months[i].label}: ${[now[i] !== null && `${inside(m)} ${text(now[i]!)}`, plan[i] !== null && `AOP ${text(plan[i]!)}`, gap(i) !== null && `variance ${apart(gap(i)!)}`].filter(Boolean).join(", ") || "nothing yet"}`;
  const ended = addUp(t.slice(0, d.done)), line = d.done ? `${d.done > 1 ? `${d.months[0].label.split(" ")[0]} to ${d.months[d.done - 1].label}` : d.months[0].label}: ${text(m.now(ended))}${compared && m.plan(ended) ? `, AOP ${text(m.plan(ended))}` : ""}.` : "No month has ended yet.";
  return (
    <div className="flex flex-1 flex-col" style={{ "--actual": tone } as React.CSSProperties}>
      <p className="min-h-[30px] px-5 pt-2.5 text-[13.5px] leading-snug text-ink-muted">{peek === null ? line : tell(peek)}</p>
      {d.form === "line"
        ? <Lines label={m.name} months={d.months} now={now} aop={plan} done={d.done} on={d.on} tone={tone} text={text} brief={(v) => `${v < 0 ? "−" : ""}${brief(v)}`} zero={!m.points} pick={d.pick} peek={setPeek} />
        : <Bars columns={d.months.map((x, i) => ({ label: x.label, now: now[i], plan: plan[i] ?? 0, soft: i >= d.done, compared: gap(i) !== null, on: d.on(i) }))} brief={brief} tell={(_, i) => tell(i)} peek={setPeek} tone={(g) => toneOf(m, g, brief(g))} chosen={() => false} choose={d.pick} />}
    </div>
  );
}
