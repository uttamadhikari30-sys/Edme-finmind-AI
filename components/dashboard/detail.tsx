"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, X } from "lucide-react";
import Money from "@/components/ui/money";
import Popup from "@/components/ui/popup";
import Stat, { Stats } from "@/components/ui/stat";
import UnitName from "@/components/ui/unit-name";
import { MEASURE, percent, quiet, toneOf, withSign } from "@/components/dashboard/measure";
import Plot, { type Drawn } from "@/components/dashboard/plot";
import { partsOf, type Figure, type Only, type Part, type World } from "@/lib/board";
import { compactLakhs, unitOf, useCurrency } from "@/lib/currency";
import { addUp, ebitda, planEbitda, share } from "@/lib/dashboard-year";
import type { Renewal } from "@/lib/path-to-aop";
import { cn } from "@/lib/utils";

/** A line of the dashboard whose detail is asked for. "Other costs" stands for several heads, "Other lines" for several products. */
export type Line = { name: string; figure: Figure; heads?: string[]; products?: string[]; state?: string; /** Renewals that did not come through. */ missed?: Renewal[]; /** The vertical chosen before. */ unit?: string };
type Way = "head" | "product" | "unit" | "state";
const TITLE: Record<Way, string> = { head: "By cost head", product: "By product line", unit: "By vertical", state: "By state" }, HEAD: Record<Way, string> = { head: "Cost head", product: "Product line", unit: "Vertical", state: "State" };
type Props = {
  line: Line; world: World; /** The part of the business the page is set to. */ scope: string; period: string; /** What the policies are, when they are not those of the period. */ note?: string; /** The chosen months have an AOP to compare with. */ compared: boolean;
  /** This login opens every page. */ full: boolean; /** Sets the page to a vertical. */ show: (unit: string) => void; close: () => void;
} & Pick<Drawn, "mode" | "months" | "done" | "on" | "pick">;

/** What is behind a line: its figures, and how they are divided. A choice in one list narrows the others, the months and the
 *  figures at the top, and the same choice again takes it back. A line with a detail of its own opens in the same place. */
export default function Detail({ line, ...props }: Props) {
  const [trail, setTrail] = useState([line]);
  return <Sheet key={trail.length} {...props} line={trail[trail.length - 1]} deeper={(to) => setTrail([...trail.slice(0, -1), { ...trail[trail.length - 1], unit: to.unit }, to])} back={trail.length > 1 ? () => setTrail(trail.slice(0, -1)) : undefined} from={trail[trail.length - 2]?.name} />;
}

function Sheet({ line, world, scope, period, note, mode, compared, months, done, on, pick, full, show, close, deeper, back, from }: Props & { deeper: (to: Line) => void; back?: () => void; from?: string }) {
  const cur = useCurrency(), [chosen, setChosen] = useState<Partial<Record<Way, string>>>(line.unit ? { unit: line.unit } : {});
  const { figure, heads, products, state } = line, policies = !!products || state !== undefined, m = MEASURE[figure], ahead = mode === "plan" && !policies, several = new Set(world.units.map((u) => u.id)).size > 1;
  /** The line itself with what was chosen. A list leaves out its own choice, so that the others stay in it. */
  const only = (but?: Way): Only => {
    const c = { ...chosen, ...(but && { [but]: undefined }) };
    return { heads: c.head ? [c.head] : heads, products: c.product ? [c.product] : products, unit: c.unit, state: state ?? c.state };
  };
  const sum = addUp(partsOf(world, "unit", only()).map((p) => p.t)), base = addUp(partsOf(world, "unit", { unit: chosen.unit }).map((p) => p.t)), earned = policies ? world.mix.reduce((t, b) => t + (!chosen.unit || b.unit === chosen.unit ? b.revenue : 0), 0) : ahead ? base.planRev : base.rev;
  const shown = (v: number) => (m.points ? percent(v) : <Money v={v} />), gap = m.now(sum) - m.plan(sum), text = m.points ? Math.abs(gap).toFixed(1) : compactLakhs(Math.abs(gap), cur), tone = toneOf(m, gap, text);
  const rank = (by: "product" | "state", key: string) => { const all = partsOf(world, by, { unit: chosen.unit }).filter((p) => p.key).sort((a, b) => b.t.rev - a.t.rev), at = all.findIndex((p) => p.key === key); return at < 0 ? null : <Stat key="rank" label={by === "product" ? "Rank among product lines" : "Rank among states"} value={`${at + 1} of ${all.length}`} />; };
  const part = (v: number, sub?: string) => <Stat key="part" label={ahead ? "Share of AOP revenue" : "Share of revenue"} value={earned > 0 ? percent(share(v, earned)) : "—"} sub={sub} />;
  const whole = ahead ? m.plan(addUp(partsOf(world, "month", only()).map((p) => p.t))) : 0, figures = (policies ? [
    <Stat key="rev" label="Revenue" value={shown(sum.rev)} mark="act" />, part(sum.rev),
    !chosen.product && !chosen.state && (products?.length === 1 ? rank("product", products[0]) : state !== undefined ? rank("state", state) : null),
  ] : [
    !ahead && <Stat key="now" label="Actual" value={shown(m.now(sum))} mark="act" />,
    (ahead || compared) && <Stat key="plan" label="AOP" value={shown(m.plan(sum))} mark="aop" />,
    compared && !ahead && <Stat key="gap" label="Variance" value={m.points ? `${withSign(gap, text)} points` : <Money v={gap} plus />} tone={tone === "text-edgreen" ? "green" : tone === "text-edred" ? "red" : undefined} sub={!m.points && m.plan(sum) > 0 ? `${share(m.now(sum), m.plan(sum)).toFixed(1)}% of AOP` : undefined} />,
    m.points && <Stat key="of" label={ahead ? "AOP EBITDA" : "EBITDA"} value={<Money v={ahead ? planEbitda(sum) : ebitda(sum)} />} sub={<>of <Money v={ahead ? sum.planRev : sum.rev} /> revenue</>} />,
    figure !== "rev" && !m.points && part(ahead ? m.plan(sum) : m.now(sum), compared && !ahead && base.planRev > 0 ? `AOP ${percent(share(m.plan(sum), base.planRev))}` : undefined),
    ahead && !m.points && whole > 0 && <Stat key="year" label="Share of the full-year AOP" value={percent(share(m.plan(sum), whole))} />,
  ]).filter(Boolean);

  const drawn = { mode, months, done, on, top: 10 } as const, narrow = (w: Way) => (p: Part) => setChosen({ ...chosen, [w]: chosen[w] === p.key ? undefined : p.key });
  const list = (w: Way, of: Figure = figure, open = narrow(w)) => { const parts = partsOf(world, w, only(w)), bars = w === "product" || w === "state" || policies; return parts.length ? [{ id: w, title: TITLE[w], sub: bars && !policies ? note : undefined, body: <Plot {...drawn} mode={bars ? "actual" : mode} figure={of} list={parts} by={w} form={bars ? "bars" : "table"} aop={!bars} head={HEAD[w]} chosen={chosen[w]} open={open} /> }] : []; };
  const into = (to: Partial<Line>) => (p: Part) => deeper({ name: p.name, figure: "rev", unit: chosen.unit, ...to });
  const blocks = line.missed ? [] : policies ? [...(products?.length === 1 ? [] : list("product")), ...(several ? list("unit") : []), ...(state === undefined ? list("state") : [])] : [
    { id: "month", title: "By month", sub: undefined, body: <Plot {...drawn} figure={figure} list={partsOf(world, "month", only())} by="month" form="columns" aop head="Month" pick={pick} /> },
    ...(several ? list("unit") : []),
    ...(figure === "rev" ? [...list("product", "rev", (p) => into({ products: [p.key] })(p)), ...list("state", "rev", (p) => into({ state: p.key })(p))] : figure === "exp" ? (heads?.length === 1 ? [] : list("head")) : list("head", "exp", (p) => into({ figure: "exp", heads: [p.key] })(p))),
  ];
  const label = (w: Way, key: string) => (w === "unit" ? world.names.get(key) ?? "Closed vertical" : key), held = (Object.entries(chosen) as [Way, string | undefined][]).filter((x): x is [Way, string] => !!x[1]);
  const product = products?.length === 1 ? products[0] : chosen.product, place = state ?? chosen.state;
  const link = line.missed ? ["/renewal-radar", "Open Renewal Radar"] : policies ? (full && (product || place) ? [`/sales-map?${new URLSearchParams({ ...(place && { state: place }), ...(product && { line: product }) })}`, "Open on the Sales Map"] : ["/clients", "Open Clients & Renewals"]) : figure === "exp" && full ? ["/cost-control", "Open Cost Control"] : ["/pl", "Open P&L"];
  const hint = line.missed ? "Lost, or expired with no result recorded." : blocks.length < 2 ? "Select a month to set the dashboard to it." : policies || figure === "exp" ? "Select a line to narrow the figures." : several ? "Select a vertical to narrow the figures, or another line for its own detail." : "Select a line for its own detail.";

  return (
    <Popup title={line.name} width={blocks.length > 1 || line.missed ? "max-w-6xl" : "max-w-3xl"} onClose={close} sub={<>{scope} · {policies && note ? note : period} · <span className="whitespace-nowrap">{m.points ? "Per cent" : unitOf(cur)}</span></>}
      tags={<>{held.map(([w, key]) => <button key={w} type="button" onClick={() => setChosen({ ...chosen, [w]: undefined })} title="Take this choice back" className="pill pill-navy flex items-center gap-1">{label(w, key)}<X className="h-3 w-3" aria-hidden /></button>)}{back && <button type="button" onClick={back} className="flex items-center text-[13px] font-semibold text-navy hover:underline"><ChevronLeft className="h-4 w-4" aria-hidden />{from}</button>}</>}>
      {line.missed ? <Missed list={line.missed} names={world.names} /> : <>
        <div className="px-5 pt-5"><Stats inset>{figures}</Stats></div>
        <div className="-mt-5 grid lg:grid-cols-2">
          {blocks.map((b, i) => (
            <section key={b.id} className={cn("flex min-w-0 flex-col border-[var(--border-2)] pb-2", i > 0 && "border-t", i === 1 && "lg:border-t-0", i % 2 > 0 && "lg:border-l", i === blocks.length - 1 && i % 2 === 0 && "lg:col-span-2")}>
              <h4 className="px-5 pb-1 pt-3.5 font-serif text-[15px] font-semibold text-ink">{b.title}{b.sub && <span className="ml-2 font-sans text-[12.5px] font-normal text-ink-subtle">{b.sub}</span>}</h4>{b.body}
            </section>
          ))}
        </div>
      </>}
      <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-2)] px-5 py-3">
        <p className="min-w-[200px] flex-1 text-[13px] text-ink-muted">{hint}</p>
        {chosen.unit && <button type="button" onClick={() => { close(); show(chosen.unit!); }} className={quiet}>Show this vertical on the dashboard</button>}
        <Link href={link[0]} className={quiet}>{link[1]}</Link>
      </div>
    </Popup>
  );
}

const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
/** The renewals behind a shortfall one by one, the largest first. */
function Missed({ list, names }: { list: Renewal[]; names: Map<string, string> }) {
  const rows = [...list].sort((a, b) => b.amount - a.amount), lost = rows.filter((r) => r.status === "lost"), total = (l: Renewal[]) => l.reduce((t, r) => t + r.amount, 0), one = new Set(rows.map((r) => r.clientId)).size === 1;
  return (
    <>
      <div className="px-5 pt-5"><Stats inset>
        <Stat label="Renewals" value={rows.length.toLocaleString("en-IN")} /><Stat label="Revenue lost" value={<Money v={total(lost)} />} tone={lost.length ? "red" : undefined} sub={`${lost.length} lost`} /><Stat label="No result recorded" value={<Money v={total(rows) - total(lost)} />} sub={`${rows.length - lost.length} expired`} />
      </Stats></div>
      <div className="-mt-5 max-h-[56vh] overflow-auto">
        <table className="fm-table">
          <thead><tr><th className="!pl-5">Expiry</th>{!one && <th>Client</th>}<th>Product line</th><th className="max-sm:hidden">Vertical</th><th>Result</th><th className="r !pr-5">Revenue</th></tr></thead>
          <tbody>{rows.slice(0, 300).map((r) => (
            <tr key={r.id}><td className="whitespace-nowrap !pl-5">{day(r.expiry)}</td>{!one && <td className="text-ink">{r.client}</td>}<td>{r.product ?? "Not named"}</td><td className="max-sm:hidden"><UnitName name={names.get(r.unit) ?? "Closed vertical"} /></td><td>{r.status === "lost" ? "Lost" : "Not recorded"}</td><td className="r !pr-5 font-semibold"><Money v={r.amount} bare /></td></tr>
          ))}</tbody>
        </table>
        {rows.length > 300 && <p className="px-5 py-2.5 text-[12.5px] text-ink-subtle">The 300 largest of {rows.length.toLocaleString("en-IN")} are shown.</p>}
      </div>
    </>
  );
}
