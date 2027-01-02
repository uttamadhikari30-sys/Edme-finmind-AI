"use client";

import { Fragment, useState } from "react";
import Link from "next/link";
import { ChevronDown } from "lucide-react";
import { BESIDE, BY_THIS, MAIN, still, TINT, type Chosen, type Row } from "@/components/allocation/use-sharing";
import { percent, quiet, withSign } from "@/components/dashboard/measure";
import Money from "@/components/ui/money";
import Stat from "@/components/ui/stat";
import UnitName from "@/components/ui/unit-name";
import { SHARED_COSTS, sum, weighed, type Sharing } from "@/lib/allocation/effect";
import { BOOKED, driverLabel } from "@/lib/allocation/model";
import { formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import { cn } from "@/lib/utils";

export const part = (v: number, of: number) => (of > 0 ? (v / of) * 100 : 0);
export const TOTAL = "total border-t-2 border-navy/20 bg-navy-50 font-semibold text-ink", FIRST = "sticky left-0 z-[1]";
const IN_RUPEES = ["aop_revenue", "premium", "claims_value", "payroll_cost"], SHARES_ONLY = ["revenue", "eb_revenue", "non_eb_revenue", "equal"];
const PAGES: Record<Sharing["purpose"], [string, string][]> = {
  aop: [["/aop-management-pl", "AOP P&L (Yearly)"], ["/management-pl-mom", "AOP P&L (Monthly)"], ["/pl-builder", "P&L Builder"]],
  mis: [["/pl", "P&L Statement"], ["/pl-builder", "P&L Builder"]],
};
const link = "font-semibold text-navy hover:underline";

/** Whom the rule hits by how much, whether it is in the P&L, and the button that puts it there. `narrow`: beside a table. */
export function Result({ d, s, narrow }: { d: Sharing; s: Chosen; narrow?: boolean }) {
  const currency = useCurrency(), C = (v: number) => formatCurrencyLakhs(v, currency), beside = { today: "in the P&L today", before: "before this change", none: "without a rule" }[s.against];
  const by = [...s.rows].sort((a, b) => b.change - a.change), up = by[0], down = by[by.length - 1], lossOf = (f: (r: Row) => number) => s.rows.filter((r) => f(r) < 0).length, losing = lossOf((r) => r.ebitda), lost = lossOf((r) => r.ebitdaWas);
  const most = (label: string, r: Row | undefined, on: boolean) => <Stat label={label} value={on ? withSign(r!.change, C(Math.abs(r!.change))) : "—"} sub={on ? <UnitName name={r!.name} code={r!.code} /> : "No vertical"} />;
  return (
    <section aria-label="What the rule does" className="fm-glass overflow-hidden rounded-[10px]">
      <div className={cn("grid grid-cols-2 gap-px bg-[var(--border-2)]", !narrow && "lg:grid-cols-4 2xl:grid-cols-[repeat(4,minmax(0,1fr))_minmax(440px,1.9fr)]")}>
        {most("Largest increase", up, !still(up?.change) && up.change > 0)}
        {most("Largest decrease", down, !still(down?.change) && down.change < 0)}
        <Stat label="Moves between verticals" value={C(sum(s.rows.map((r) => Math.max(0, r.change))))} sub={`Of ${C(sum(s.rows.map((r) => r.total)))}. The total stays`} />
        <Stat label="Verticals with a loss" value={`${losing} of ${s.rows.length}`} tone={losing > lost ? "red" : undefined} sub={`${lost} ${beside}`} />
        <div className={cn("col-span-2 flex flex-wrap items-center gap-x-4 gap-y-3 bg-card px-5 py-3.5", !narrow && "lg:col-span-4 2xl:col-span-1")}>
          <div role="status" className="min-w-[200px] flex-1 text-[13px] leading-snug text-ink-muted">
            {d.frozen ? <><b className="block text-[14px] font-semibold text-ink">Frozen with the AOP</b>No rule moves this cost any more. Finance can reopen it under <Link href="/aop-approvals" className={link}>AOP Approvals</Link>.</>
              : s.error ? <b className="font-semibold text-edred">{s.error}</b>
              : s.isLive ? <><b className="block text-[14px] font-semibold text-edgreen">In the P&L of every vertical</b>{s.pushed ? <>See it in {PAGES[d.purpose].map(([href, label], i, l) => <Fragment key={href}>{i === 0 ? "" : i === l.length - 1 ? " and " : ", "}<Link href={href} className={link}>{label}</Link></Fragment>)}.</> : "Change a driver to see what it would move."}</>
              : <><b className="block text-[14px] font-semibold text-gold">Not in the P&L yet</b>{d.canEdit ? "This is a preview. Push it to update the P&L everywhere." : "Finance, the CFO or the Owner can push it."}</>}
          </div>
          {d.canEdit && !d.frozen && <div className="flex flex-wrap items-center gap-2">
            {s.pushed && s.undo && <button type="button" disabled={s.busy} className={quiet} onClick={s.undo}>Undo</button>}
            {s.reset && <button type="button" disabled={s.busy} className={quiet} onClick={s.reset}>Reset</button>}
            <button type="button" disabled={s.busy || s.isLive} className={MAIN} onClick={s.push}>{s.busy ? "Updating…" : "Push to Vertical P&L"}</button>
          </div>}
        </div>
      </div>
    </section>
  );
}

const KEYS = { code: null, before: (r: Row) => r.before, total: (r: Row) => r.total, change: (r: Row) => r.change, ebitdaWas: (r: Row) => r.ebitdaWas, ebitda: (r: Row) => r.ebitda, margin: (r: Row) => part(r.ebitda, r.revenue) };
export type Order = keyof typeof KEYS;
/** The verticals in the order of a heading, and the headings that set it. */
export function useOrder(rows: Row[]) {
  const [order, setOrder] = useState<{ by: Order; down: boolean }>({ by: "code", down: false }), of = KEYS[order.by];
  const sorted = of ? [...rows].sort((a, b) => (order.down ? -1 : 1) * (of(a) - of(b))) : order.down ? [...rows].reverse() : rows;
  const head = (by: Order, label: string, left?: boolean) => (
    <th className={cn(left ? "left-0" : "r", "!whitespace-normal")} aria-sort={order.by === by ? (order.down ? "descending" : "ascending") : undefined}>
      <button type="button" title="Sort by this" onClick={() => setOrder(order.by === by ? { by, down: !order.down } : { by, down: by !== "code" })} className={cn("font-semibold hover:underline", !left && "text-right")}>{label}{order.by === by && <ChevronDown aria-hidden className={cn("ml-0.5 inline h-3.5 w-3.5", !order.down && "rotate-180")} />}</button>
    </th>
  );
  return { sorted, head };
}

/** Every vertical before and after the rule. A click on one shows why. `kind`: one kind of cost only. */
export function ImpactTable({ d, s, kind }: { d: Sharing; s: Chosen; kind?: number }) {
  const [open, setOpen] = useState<string | null>(null), { sorted, head } = useOrder(s.rows), all = (f: (r: Row) => number) => sum(s.rows.map(f)), was = BESIDE[s.against], now = BY_THIS(s);
  const far = Math.max(...s.rows.map((r) => Math.abs(r.change)), 1e-9), moved = all((r) => r.change), revenue = all((r) => r.revenue), ebitda = all((r) => r.ebitda), group = "!text-center";
  return (
    <table className="fm-table" style={{ minWidth: 860 }}>
      <thead>
        <tr><th className="left-0" /><th colSpan={3} className={group}>{kind === undefined ? "Mid Office and Support cost" : SHARED_COSTS[kind].label}</th><th /><th colSpan={3} className={group}>EBITDA</th></tr>
        <tr>{head("code", "Vertical", true)}{head("before", was)}{head("total", now)}{head("change", "Change")}<th data-bars style={{ width: "20%" }} aria-label="Less or more cost" />{head("ebitdaWas", was)}{head("ebitda", now)}{head("margin", "Margin")}</tr>
      </thead>
      <tbody>
        {sorted.map((r) => (
          <Fragment key={r.id}>
            <tr className={d.frozen ? undefined : "cursor-pointer"} onClick={d.frozen ? undefined : () => setOpen(open === r.id ? null : r.id)}>
              <td className={cn(FIRST, "min-w-[180px] bg-card text-[13px] font-semibold text-ink")}>{d.frozen ? <UnitName name={r.name} code={r.code} /> : <button type="button" aria-expanded={open === r.id} title="Show why" className="inline-flex items-center gap-1.5 text-left font-semibold"><ChevronDown aria-hidden className={cn("h-3.5 w-3.5 shrink-0 text-ink-subtle transition-transform", open !== r.id && "-rotate-90")} /><UnitName name={r.name} code={r.code} /></button>}</td>
              <td className="r text-ink-muted"><Money v={r.before} /></td><td className="r font-semibold text-ink"><Money v={r.total} /></td>
              <td className="r font-semibold text-ink">{still(r.change) ? "—" : <Money v={r.change} plus />}</td>
              <td><div className="relative h-3"><i aria-hidden className="absolute -inset-y-[5px] left-1/2 w-px bg-[var(--border)]" /><i aria-hidden className={cn("absolute inset-y-0 transition-[width] duration-500 motion-reduce:transition-none", r.change > 0 ? "left-1/2 rounded-r-[4px]" : "right-1/2 rounded-l-[4px]")} style={{ width: still(r.change) ? 0 : `${(Math.abs(r.change) / far) * 50}%`, background: r.change > 0 ? "var(--amber)" : "var(--teal)" }} /></div></td>
              <td className={cn("r", r.ebitdaWas < 0 ? "text-edred" : "text-ink-muted")}><Money v={r.ebitdaWas} /></td><td className={cn("r font-semibold", r.ebitda < 0 ? "text-edred" : "text-ink")}><Money v={r.ebitda} /></td><td className={cn("r", r.ebitda < 0 && "text-edred")}>{percent(part(r.ebitda, r.revenue))}</td>
            </tr>
            {open === r.id && !d.frozen && <tr data-aside><td colSpan={8} className="!px-4 !pb-4 !pt-1"><Why r={r} d={d} s={s} kinds={kind === undefined ? [0, 1, 2, 3] : [kind]} /></td></tr>}
          </Fragment>
        ))}
        <tr className={TOTAL}><td className={cn(FIRST, "bg-navy-50")}>Company</td><td className="r"><Money v={all((r) => r.before)} /></td><td className="r"><Money v={all((r) => r.total)} /></td><td className="r">{still(moved) ? "—" : <Money v={moved} plus />}</td><td /><td className="r"><Money v={all((r) => r.ebitdaWas)} /></td><td className="r"><Money v={ebitda} /></td><td className="r">{percent(part(ebitda, revenue))}</td></tr>
      </tbody>
    </table>
  );
}

/** Why a vertical bears what it does: how much of each driver is its own. */
function Why({ r, d, s, kinds }: { r: Row; d: Sharing; s: Chosen; kinds: number[] }) {
  const currency = useCurrency(), C = (v: number) => formatCurrencyLakhs(v, currency);
  const volume = (driver: string) => {
    const f = d.figures[driver], of = (l?: number[], v?: number) => (l ? sum(l) : v ?? 0);
    if (!f || SHARES_ONLY.includes(driver)) return "—";
    const own = of(f.bands?.[r.id], f.by[r.id]), all = f.bands ? sum(Object.values(f.bands).map(sum)) : sum(Object.values(f.by)), show = IN_RUPEES.includes(driver) ? C : (v: number) => v.toLocaleString("en-IN", { maximumFractionDigits: 1 });
    return `${show(own)} of ${show(all)}`;
  };
  return (
    <table className="fm-table rounded-lg bg-card-alt">
      <thead><tr><th>Cost</th><th>Shared by</th><th className="r">Its volume</th><th className="r">Its share</th><th className="r">{BY_THIS(s)}</th><th className="r">{BESIDE[s.against]}</th><th className="r">Change</th></tr></thead>
      {kinds.map((k) => {
        const own = r.own[k], lines = s.ways[k].filter((x) => x.pct > 0), shared = d.base.shared[k];
        const list: { name: string; volume: string; share?: number; cost: number }[] = lines[0]?.driver === BOOKED ? [{ name: driverLabel(BOOKED), volume: "—", cost: r.plain[k] }]
          : [...lines.map((x) => { const w = weighed(x, d.figures), share = w.all > 0 ? (w.by[r.id] ?? 0) / w.all : 0; return { name: `${lines.length > 1 ? `${+x.pct.toFixed(2)}% ` : ""}${driverLabel(x.driver)}`, volume: volume(x.driver), share: share * 100, cost: (shared * x.pct * share) / 100 }; }), ...(Math.abs(own) >= 5e4 ? [{ name: "Not moved by the drivers", volume: "—", cost: own }] : [])];
        return (
          <tbody key={k}>
            {list.map((x, i) => (
              <tr key={x.name}>
                {i === 0 && <td rowSpan={list.length} className="text-ink"><span className="inline-flex items-center gap-1.5"><i aria-hidden className="h-2.5 w-2.5 rounded-[2px]" style={{ background: TINT[k] }} />{SHARED_COSTS[k].label}</span></td>}
                <td className="text-ink-muted">{x.name}</td><td className="r whitespace-nowrap text-ink-muted">{x.volume}</td><td className="r">{x.share === undefined ? "—" : percent(x.share)}</td><td className="r font-semibold text-ink"><Money v={x.cost} /></td>
                {i === 0 && <><td rowSpan={list.length} className="r"><Money v={r.was[k]} /></td><td rowSpan={list.length} className="r">{still(r.cost[k] - r.was[k]) ? "—" : <Money v={r.cost[k] - r.was[k]} plus />}</td></>}
              </tr>
            ))}
          </tbody>
        );
      })}
    </table>
  );
}
