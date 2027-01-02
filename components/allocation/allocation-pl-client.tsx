"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import CostCards from "@/components/allocation/cost-cards";
import DemoNote from "@/components/allocation/demo-note";
import { ORDERED } from "@/components/allocation/driver-list";
import { FIRST, ImpactTable, part, Result, TOTAL, useOrder } from "@/components/allocation/impact";
import { BESIDE, still, TINT, usePageRefresh, useSharing, type Chosen, type Row } from "@/components/allocation/use-sharing";
import { percent } from "@/components/dashboard/measure";
import { Card, CardHeader } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import ExportButtons from "@/components/ui/export-buttons";
import Money from "@/components/ui/money";
import UnitName from "@/components/ui/unit-name";
import { costBy, sameWay, SHARED_COSTS, shareBy, sum, type Sharing } from "@/lib/allocation/effect";
import { driverLabel, RECOMMENDED, slice, type Way } from "@/lib/allocation/model";
import { formatCurrencyLakhs, unitOf, useCurrency } from "@/lib/currency";
import { cn } from "@/lib/utils";

/** Finance and the CFO choose how each kind of shared cost is divided, see at once whom it hits by how much, and put it into
 *  the P&L. */
export default function AllocationPLClient({ data: d }: { data: Sharing }) {
  const currency = useCurrency(), table = useRef<HTMLDivElement>(null), s = useSharing(d, usePageRefresh());
  const [view, setView] = useState<"impact" | "pl" | "compare">("impact"), [which, setWhich] = useState("all"), kinds = which === "all" ? [0, 1, 2, 3] : [Number(which)];
  return (
    <div className="space-y-3.5">
      <CostCards d={d} s={s} />
      <Result d={d} s={s} />
      <Card>
        <CardHeader title={{ impact: "Impact on each vertical", pl: "P&L of each vertical", compare: `One driver for the whole cost, in ${unitOf(currency)}` }[view]} right={<>
          {view === "compare" && <Choice label="Cost" value={which} options={[{ id: "all", label: "All four" }, ...SHARED_COSTS.map((k, i) => ({ id: String(i), label: k.label.replace("Support & Common", "Support") }))]} onChange={(v) => setWhich(v)} />}
          <Choice label="View" value={view} options={[{ id: "impact", label: "Impact" }, { id: "pl", label: "P&L" }, ...(d.frozen ? [] : [{ id: "compare" as const, label: "Compare drivers" }])]} onChange={(v) => setView(v)} />
          <ExportButtons reportName={`Allocation wise P&L ${d.fy}`} containerRef={table} />
        </>} />
        <div ref={table} className="overflow-x-auto">
          {view === "impact" && <ImpactTable d={d} s={s} />}
          {view === "pl" && <Statement d={d} s={s} />}
          {view === "compare" && !d.frozen && <Compare d={d} s={s} which={kinds} C={(v) => formatCurrencyLakhs(v, currency)} />}
        </div>
      </Card>
      <p className="px-1 text-[12.5px] leading-relaxed text-ink-subtle">
        {view === "compare" && "Amber is more cost for the vertical than in the P&L today and teal is less: the deeper the colour, the more of its own revenue. "}
        {!d.frozen && <><DemoNote d={d} ways={s.ways} />The volumes of each driver are under <Link href="/rule-engine/allocation?show=volumes" className="font-semibold text-navy hover:underline">Allocation Rules</Link>. {d.misFrom && `The Latest Estimate and MIS Actual can take the same rule from ${d.misFrom}.`}</>}
      </p>
    </div>
  );
}

/** From revenue to EBITDA, a vertical to a line. */
function Statement({ d, s }: { d: Sharing; s: Chosen }) {
  const { sorted, head } = useOrder(s.rows), fees = s.rows.some((r) => r.fees > 0), all = (f: (r: Row) => number) => sum(s.rows.map(f)), was = BESIDE[s.against], beside = was.charAt(0).toLowerCase() + was.slice(1);
  const line = (r: Pick<Row, "revenue" | "fees" | "cm1" | "cost" | "ebitda" | "ebitdaWas" | "change">) => <>
    <td className="r font-semibold text-ink"><Money v={r.revenue} /></td>{fees && <><td className="r">{r.fees ? <Money v={r.fees} /> : "—"}</td><td className="r"><Money v={r.revenue - r.fees} /></td></>}
    <td className="r"><Money v={r.revenue - r.fees - r.cm1} /></td><td className="r font-semibold text-ink"><Money v={r.cm1} /></td><td className="r"><Money v={r.cost[0]} /></td><td className="r"><Money v={r.cost[1]} /></td><td className="r font-semibold text-ink"><Money v={r.cm1 - r.cost[0] - r.cost[1]} /></td><td className="r"><Money v={r.cost[2]} /></td><td className="r"><Money v={r.cost[3]} /></td>
    <td className={cn("r font-semibold", r.ebitda < 0 ? "text-edred" : "text-ink")}><Money v={r.ebitda} /></td><td className={cn("r", r.ebitda < 0 && "text-edred")}>{percent(part(r.ebitda, r.revenue))}</td><td className="r"><Money v={r.ebitdaWas} /></td><td className="r">{still(r.change) ? "—" : <Money v={-r.change} plus />}</td></>;
  const dot = (i: number, label: string) => <th className="r !whitespace-normal"><i aria-hidden className="mr-1.5 inline-block h-2.5 w-2.5 rounded-[2px]" style={{ background: TINT[i] }} />{label}</th>;
  return (
    <table className="fm-table" style={{ minWidth: fees ? 1640 : 1420 }}>
      <thead><tr>{head("code", "Vertical", true)}<th className="r hi !whitespace-normal">AOP Revenue <span className="whitespace-nowrap">{d.fy}</span></th>{fees && <><th className="r !whitespace-normal">Distribution fees</th><th className="r !whitespace-normal">Net Revenue</th></>}<th className="r !whitespace-normal">Direct cost</th><th className="r !whitespace-normal">Contribution Margin 1</th>{dot(0, "Mid Office Payroll")}{dot(1, "Mid Office Non Payroll")}<th className="r !whitespace-normal">Contribution Margin 2</th>{dot(2, "Support Payroll")}{dot(3, "Support Non Payroll")}{head("ebitda", "EBITDA")}{head("margin", "Margin")}{head("ebitdaWas", `EBITDA ${beside}`)}<th className="r !whitespace-normal">EBITDA change</th></tr></thead>
      <tbody>
        {sorted.map((r) => <tr key={r.id}><td className={cn(FIRST, "min-w-[190px] bg-card text-[13px] font-semibold text-ink")}><UnitName name={r.name} code={r.code} /></td>{line(r)}</tr>)}
        <tr className={TOTAL}><td className={cn(FIRST, "bg-navy-50")}>Company</td>{line({ revenue: all((r) => r.revenue), fees: all((r) => r.fees), cm1: all((r) => r.cm1), cost: SHARED_COSTS.map((_, i) => all((r) => r.cost[i])), ebitda: all((r) => r.ebitda), ebitdaWas: all((r) => r.ebitdaWas), change: all((r) => r.change) })}</tr>
      </tbody>
    </table>
  );
}

/** What each vertical would bear by every driver that has figures. The heading names the unit, so that all verticals fit. */
function Compare({ d, s, which, C }: { d: Sharing; s: Chosen; which: number[]; C: (v: number) => string }) {
  const { units, base, figures } = d, of = (c: number[]) => sum(which.map((i) => c[i])), now = base.units.map((u) => of(u.now));
  const list = useMemo(() => {
    const all = (id: string, label: string, way: (i: number) => Way) => ({ id, label, way, cost: costBy(base, SHARED_COSTS.map((_, i) => shareBy(way(i), figures))) });
    return [all("mix", "Recommended mix", (i) => RECOMMENDED[SHARED_COSTS[i].category]), ...ORDERED.filter((x) => figures[x.id]).map((x) => all(x.id, driverLabel(x.id), () => [slice(x.id)]))];
  }, [base, figures]);
  const ends = units.map((_, u) => { const l = [...list].sort((a, b) => of(a.cost[u]) - of(b.cost[u])); return [l[0].label, l[l.length - 1].label]; });
  const tint = (v: number, u: number) => { const move = part(v - now[u], base.units[u].revenue), deep = Math.round(Math.min(1, Math.abs(move) / 30) * 40); return deep < 2 ? undefined : { background: `color-mix(in srgb, var(${move > 0 ? "--amber" : "--teal"}) ${deep}%, rgb(var(--surface-rgb)))` }; };
  const beside = (v: number, u: number) => `${units[u].name}: ${still(v - now[u]) ? "as" : `${C(Math.abs(v - now[u]))} ${v > now[u] ? "more" : "less"} than`} in the P&L today`, cell = "r !px-2";
  return (
    <table className="fm-table table-fixed" style={{ minWidth: 244 + units.length * 81 }}>
      <thead><tr><th className="left-0" style={{ width: 244 }}>Shared by</th>{units.map((u) => <th key={u.id} className="r !whitespace-normal !px-2 align-bottom leading-tight"><UnitName name={u.name} code={u.code} below /></th>)}</tr></thead>
      <tbody>
        <tr className={TOTAL}><td className={cn(FIRST, "bg-navy-50")}>In the P&L today</td>{now.map((v, u) => <td key={units[u].id} className={cell}><Money v={v} bare /></td>)}</tr>
        {list.map((m) => {
          const on = which.every((i) => sameWay(s.ways[i], m.way(i)));
          return (
            <tr key={m.id}>
              <td data-text={m.label} className={cn(FIRST, on ? "bg-navy-50" : "bg-card")}><span className="flex items-center justify-between gap-2"><span className={cn("text-ink", on && "font-semibold")}>{m.label}</span>{on ? <span className="pill pill-navy">Chosen</span> : <button type="button" className="text-[12.5px] font-semibold text-navy hover:underline" aria-label={`Use ${m.label}`} onClick={() => s.choose((w, i) => (which.includes(i) ? m.way(i) : w))}>Use</button>}</span></td>
              {m.cost.map((c, u) => <td key={units[u].id} className={cn(cell, "text-ink", on && "font-semibold")} style={tint(of(c), u)} title={beside(of(c), u)}><Money v={of(c)} bare /></td>)}
            </tr>
          );
        })}
        {["Lowest by", "Highest by"].map((name, i) => <tr key={name} className={i ? undefined : "border-t-2 border-navy/20"}><td className={cn(FIRST, "bg-card font-semibold text-ink")}>{name}</td>{ends.map((e, u) => <td key={units[u].id} className="!px-2 text-right align-top text-[12.5px] leading-snug text-ink-muted">{e[i]}</td>)}</tr>)}
      </tbody>
    </table>
  );
}
