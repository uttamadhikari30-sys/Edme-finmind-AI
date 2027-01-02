"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import { KpiStrip, type Kpi } from "@/components/ui/kpi-card";
import { Figure } from "@/components/ui/stat";
import UnitName from "@/components/ui/unit-name";
import IndiaMap, { STATES, type Tip } from "@/components/geo/india-map";
import { COVERAGE } from "@/components/sales/dimension-perf-client";
import { NOT_TAGGED } from "@/lib/sales/data-cuts";
import type { Rollup } from "@/lib/sales/policy-rollups";
import { placesOf, type Opener, type StateLines } from "@/lib/sales/state-lines";
import { cn } from "@/lib/utils";

/** What a state is made of. */
type Side = "lines" | "branches" | "industries" | "verticals";
export type Drill = Record<string, Record<Side, Rollup[]>>;
type Order = "revenue" | "growth" | "open";
const SIDES: { id: Side; label: string }[] = [{ id: "lines", label: "Line of Business" }, { id: "branches", label: "Branches" }, { id: "industries", label: "Industries" }, { id: "verticals", label: "Sales Heads" }];
const LINK = "font-semibold text-navy hover:underline";

export default function SalesMapClient({ byState, byLine, drill, reach, openers, codes, total, totals, period, open = "", openLine = "" }: {
  byState: Rollup[]; byLine: Rollup[]; drill: Drill; /** What the clients of a state could still take. */ reach: Record<string, StateLines>; /** Lines to begin with in a state without clients. */ openers: Opener[];
  /** The code of each vertical. */ codes: Record<string, string>; total: number; totals: Rollup; /** The months covered, such as "Apr to Nov 2026". */ period: string; /** The state to start on. */ open?: string; /** The line to start on. */ openLine?: string;
}) {
  const currency = useCurrency(), C = (v: number) => formatCurrencyLakhs(v, currency), top = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState<string>(STATES.includes(open) ? open : byState[0]?.key ?? ""), [line, setLine] = useState(openLine), [side, setSide] = useState<Side>("lines"), [all, setAll] = useState(false), [order, setOrder] = useState<Order>("revenue");
  const part = (v: number, whole = total) => `${whole > 0 ? ((v / whole) * 100).toFixed(1) : "0.0"}%`, lineName = byLine.find((l) => l.key === line)?.label ?? "";

  // The map shows all revenue, or that of one line. A state keeps its colour.
  const inLine = (state: string, id: string) => drill[state]?.lines.find((l) => l.key === id);
  const values = useMemo(() => Object.fromEntries(byState.map((s) => [s.key, line ? inLine(s.key, line)?.revenue ?? 0 : s.revenue])), [byState, line]); // eslint-disable-line react-hooks/exhaustive-deps
  const colours = useMemo(() => byState.map((s) => s.key).filter((k) => STATES.includes(k)), [byState]);
  const places = useMemo(() => ({ now: placesOf(byState, (s) => s.revenue), before: placesOf(byState, (s) => s.revPrev), lineNow: placesOf(byLine, (l) => l.revenue), lineBefore: placesOf(byLine, (l) => l.revPrev) }), [byState, byLine]);
  const tip = (name: string): Tip => {
    const s = byState.find((x) => x.key === name), v = line ? inLine(name, line) : s;
    if (!v) return { title: name, note: line && s ? `No ${lineName} placed here yet` : "Untapped · no business placed" };
    return { title: name, rows: [
      { label: line ? lineName : "Revenue", value: C(v.revenue) }, { label: "GWP", value: C(v.gwp) }, { label: line ? "Of the state" : "Share", value: part(v.revenue, line ? s!.revenue : total) },
      { label: "Growth", value: yoy(v), tone: v.revPrev <= 0 ? undefined : v.growthPct >= 0 ? "text-edgreen" : "text-edred" }, { label: "Clients", value: String(v.clients) },
    ] };
  };
  const show = (state: string) => { setSelected(state); setAll(false); }, up = () => top.current?.scrollIntoView({ behavior: "smooth", block: "start" }), choose = (id: string) => setLine((l) => (l === id ? "" : id));

  const sel = byState.find((s) => s.key === selected), d = drill[selected], r = reach[selected], rows = d?.[side] ?? [], whole = rows.reduce((t, x) => t + x.revenue, 0), most = side === "lines" ? rows.length : 6;
  const ranked = [...byState].sort((a, b) => Number(a.key === NOT_TAGGED) - Number(b.key === NOT_TAGGED) || (order === "growth" ? Number(b.revPrev > 0) - Number(a.revPrev > 0) || b.growthPct - a.growthPct : order === "open" ? (reach[b.key]?.worth ?? 0) - (reach[a.key]?.worth ?? 0) : b.revenue - a.revenue));
  // Where a line earns the most, and its place in the state that is chosen.
  const inState = !!sel && selected !== NOT_TAGGED;
  const best = (id: string) => byState.filter((s) => s.key !== NOT_TAGGED).map((s) => ({ state: s.key, v: inLine(s.key, id)?.revenue ?? 0 })).sort((a, b) => b.v - a.v)[0], here = placesOf(d?.lines ?? [], (l) => l.revenue);

  const national: Kpi[] = [
    { label: "Revenue (brokerage)", value: C(totals.revenue), delta: totals.revPrev > 0 ? totals.growthPct : undefined, sub: totals.revPrev > 0 ? "on the year before" : period },
    { label: "GWP placed", value: C(totals.gwp) },
    { label: "Avg yield %", value: `${totals.yieldPct.toFixed(1)}%` },
    { label: "Active clients", value: totals.clients.toLocaleString("en-IN") },
    { label: "States covered", value: String(byState.filter((s) => s.key !== NOT_TAGGED).length) },
  ];

  return (
    <div className="space-y-4">
      <KpiStrip items={national} />

      <div ref={top} className="grid scroll-mt-[76px] grid-cols-1 items-start gap-4 lg:grid-cols-5">
        {/* Map */}
        <Card className="lg:sticky lg:top-[76px] lg:col-span-3">
          <CardHeader title={line ? `${lineName} by state` : "Revenue by state"} tag={{ label: `Brokerage · ${period}` }} right={line && <button type="button" onClick={() => setLine("")} className={cn("text-[12.5px]", LINK)}>Show all lines</button>} />
          <CardBody className="px-4 py-3">
            <IndiaMap label={line ? `India, ${lineName} by state` : "India sales map"} values={values} order={colours} tip={tip} selected={selected} onSelect={show} hint="Each state colour-coded · select a state for its lines of business" none={line ? `No ${lineName} yet` : "Untapped (no business placed)"} />
          </CardBody>
        </Card>

        {/* The state that is chosen */}
        <Card className="lg:col-span-2">
          <CardHeader title={selected || "Select a state"} right={sel && <span className="text-[13px] text-ink-muted">{places.now.has(selected) && `No. ${places.now.get(selected)} of ${places.now.size} · `}{part(sel.revenue)} of India</span>} />
          <CardBody className="px-5 py-4">
            {sel && (
              <>
                <div className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
                  <Figure label="Revenue" value={C(sel.revenue)} />
                  <Figure label="GWP" value={C(sel.gwp)} />
                  <Figure label="Growth YoY" value={yoy(sel)} tone={sel.revPrev <= 0 ? undefined : sel.growthPct >= 0 ? "green" : "red"} />
                  <Figure label="Clients" value={String(sel.clients)} />
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-2)] pt-4">
                  <h4 className="text-[14px] font-semibold text-ink">Revenue earned by</h4>
                  <Choice label="Revenue earned by" value={side} options={SIDES} onChange={(v) => setSide(v)} />
                </div>
                <ul className="mt-2">
                  {rows.slice(0, most).map((x) => {
                    const pick = side === "lines" && x.key !== NOT_TAGGED, text = (
                      <>
                        <span className="flex items-baseline justify-between gap-3 text-[13px]">
                          <span className={cn("min-w-0 truncate", line && line === x.key ? "font-semibold text-navy" : "text-ink-muted")}>{side === "verticals" ? <UnitName name={x.label} code={codes[x.key]} /> : x.label}</span>
                          <span className="shrink-0 font-mono font-semibold text-ink">{C(x.revenue)}<span className="ml-2 inline-block w-[46px] text-right text-[12.5px] font-normal text-ink-subtle">{part(x.revenue, whole)}</span></span>
                        </span>
                        <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-bg-alt"><span className="block h-full rounded-full" style={{ width: part(x.revenue, whole), background: "var(--actual)" }} /></span>
                      </>
                    );
                    return <li key={x.key}>{pick ? <button type="button" aria-pressed={line === x.key} onClick={() => choose(x.key)} title={line === x.key ? "Show all lines on the map" : `Show ${x.label} on the map`} className="block w-full rounded-md px-1.5 py-1.5 text-left transition hover:bg-bg-alt">{text}</button> : <div className="px-1.5 py-1.5">{text}</div>}</li>;
                  })}
                </ul>

                <Suggestions state={selected} r={r} all={all} setAll={setAll} C={C} period={period} />
              </>
            )}
            {!sel && selected && (
              <>
                <p className="text-[13.5px] text-ink-muted">No business has been placed in this state, {period}.</p>
                {openers.length > 0 && (
                  <>
                    <h4 className="mt-4 border-t border-[var(--border-2)] pt-4 text-[14px] font-semibold text-ink">Begin with what clients across India buy most</h4>
                    <ol>{openers.map((o) => <li key={o.id} className="border-b border-[var(--border-2)] py-3 last:border-0"><p className="flex items-baseline justify-between gap-3 text-[13.5px] font-semibold text-ink"><span>{o.line}</span><span className="shrink-0 font-mono">{C(o.each)}</span></p><p className="text-[13px] text-ink-muted">{o.how}</p></li>)}</ol>
                    <p className="mt-1 text-[12.5px] text-ink-subtle">The amount is the revenue of one client on average, {period}.</p>
                  </>
                )}
                <Link href="/market-opportunity" className={cn("mt-3 inline-block text-[13px]", LINK)}>View Market Opportunity</Link>
              </>
            )}
          </CardBody>
        </Card>
      </div>

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title="States ranked" right={<Choice label="Rank the states by" value={order} options={[{ id: "revenue", label: "Revenue" }, { id: "growth", label: "Growth" }, { id: "open", label: "Still to win" }]} onChange={(v) => setOrder(v)} />} />
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead><tr><th style={{ width: 62 }}>Rank</th><th>State</th><th className="r">Revenue</th><th className="r">Share</th><th className="r">Growth YoY</th><th className="r">Clients</th><th>Largest line</th><th className="r" title="What the lines its clients hold less often than clients across India would bring">Still to win</th></tr></thead>
              <tbody>
                {ranked.map((s, i) => {
                  const on = s.key === selected, lead = drill[s.key]?.lines[0];
                  return (
                    <tr key={s.key} className={cn("cursor-pointer", on && "bg-navy/[0.09]")} onClick={() => { show(s.key); up(); }}>
                      <td className="font-mono font-semibold">{s.key === NOT_TAGGED ? "" : order === "revenue" ? places.now.get(s.key) ?? "—" : i + 1}{order === "revenue" && <Was now={places.now.get(s.key)} before={places.before.get(s.key)} />}</td>
                      <td><button type="button" className={cn("text-left font-semibold", on ? "text-navy" : "text-ink")}>{s.label}</button></td>
                      <td className="r font-mono font-semibold">{C(s.revenue)}</td>
                      <td className="r font-mono text-ink-subtle">{part(s.revenue)}</td>
                      <td className={cn("r font-mono", growthTone(s))}>{yoy(s)}</td>
                      <td className="r font-mono text-ink-subtle">{s.clients}</td>
                      <td className="text-ink-muted">{lead?.label ?? "—"}</td>
                      <td className="r font-mono">{reach[s.key]?.worth ? C(reach[s.key].worth) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <CardHeader title="Products ranked" right={<span className="text-[13px] text-ink-muted">Select one to see it on the map</span>} />
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead><tr><th style={{ width: 62 }}>Rank</th><th>Line of Business</th><th className="r">Revenue</th><th className="r">Share</th><th className="r">Growth YoY</th><th className="r">Clients</th><th>Best state</th>{inState && <th className="r">Rank in {selected}</th>}</tr></thead>
              <tbody>
                {byLine.map((l) => {
                  const named = l.key !== NOT_TAGGED, on = named && l.key === line, lead = best(l.key);
                  return (
                    <tr key={l.key} className={cn(named && "cursor-pointer", on && "bg-navy/[0.09]")} onClick={named ? () => { choose(l.key); if (!on) up(); } : undefined}>
                      <td className="font-mono font-semibold">{named ? places.lineNow.get(l.key) ?? "—" : ""}<Was now={places.lineNow.get(l.key)} before={places.lineBefore.get(l.key)} /></td>
                      <td>{named ? <button type="button" aria-pressed={on} className={cn("text-left font-semibold", on ? "text-navy" : "text-ink")}>{l.label}</button> : <span className="font-semibold">{l.label}</span>}</td>
                      <td className="r font-mono font-semibold">{C(l.revenue)}</td>
                      <td className="r font-mono text-ink-subtle">{part(l.revenue)}</td>
                      <td className={cn("r font-mono", growthTone(l))}>{yoy(l)}</td>
                      <td className="r font-mono text-ink-subtle">{l.clients}</td>
                      <td className="text-ink-muted">{lead?.v > 0 ? lead.state : "—"}</td>
                      {inState && <td className="r font-mono">{here.has(l.key) ? `${here.get(l.key)} of ${here.size}` : named ? "Not placed" : "—"}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
      <p className="px-1 text-[12.5px] text-ink-subtle">{COVERAGE} Still to win is what a state would bring if its own clients held each line as often as clients across India do, at the average revenue of a client in that line.</p>
    </div>
  );
}

/** The lines the clients of a state could still take, the largest first, with the way in and whom to ask. */
function Suggestions({ state, r, all, setAll, C, period }: { state: string; r?: StateLines; all: boolean; setAll: (v: boolean) => void; C: (v: number) => string; period: string }) {
  if (!r) return null;
  const shown = all ? r.chances : r.chances.slice(0, 3);
  return (
    <section className="mt-4 border-t border-[var(--border-2)] pt-4">
      <div className="flex items-baseline justify-between gap-3">
        <h4 className="text-[14px] font-semibold text-ink">How to grow the other lines</h4>
        {r.worth > 0 && <span className="shrink-0 text-[13px] text-ink-muted">Together <b className="font-mono font-semibold text-edgreen">+{C(r.worth)}</b></span>}
      </div>
      {r.chances.length ? (
        <>
          <ol>
            {shown.map((c) => (
              <li key={c.id} className="border-b border-[var(--border-2)] py-3 last:border-0">
                <p className="flex items-baseline justify-between gap-3 text-[13.5px] font-semibold text-ink"><span>{c.line}</span><span className="shrink-0 font-mono text-edgreen">+{C(c.worth)}</span></p>
                <p className="mt-0.5 text-[13px] text-ink-muted">{c.holders ? `${c.holders} of ${r.clients} clients ${c.holders === 1 ? "holds" : "hold"} it` : r.clients === 1 ? "The one client here does not hold it" : `None of ${r.clients} clients holds it`}, {(c.usual * 100).toFixed(0)}% across India. {c.more === 1 ? "One more client reaches" : `${c.more} more clients reach`} that level.</p>
                <p className="mt-0.5 text-[13px] text-ink">{c.how}</p>
                {c.first.length > 0 && <p className="mt-0.5 text-[13px] text-ink-muted">Ask first: {c.first.map((f, i) => <span key={f.name + i}>{i > 0 && ", "}<b className="font-semibold text-ink">{f.name}</b>{f.holds.length > 0 && ` (${f.holds.slice(0, 2).join(", ")}${f.holds.length > 2 ? ` and ${f.holds.length - 2} more` : ""})`}</span>)}</p>}
              </li>
            ))}
          </ol>
          {r.chances.length > 3 && <button type="button" onClick={() => setAll(!all)} className={cn("text-[13px]", LINK)}>{all ? "Show the first three" : `Show all ${r.chances.length}`}</button>}
          <p className="mt-2 text-[12.5px] text-ink-subtle">The amounts are at the average revenue of a client in the line, {period}.</p>
        </>
      ) : (
        <p className="mt-1.5 text-[13px] text-ink-muted">Clients in {state} hold every line as often as clients across India do.{r.single > 0 && <> {r.single} of {r.clients} {r.single === 1 ? "holds" : "hold"} one line only: offer them a second one. <Link href="/clients" className={LINK}>View Clients</Link></>}</p>
      )}
    </section>
  );
}

/** The place of the year before, where it was another one. */
const Was = ({ now, before }: { now?: number; before?: number }) => (now && before && before !== now ? <span className={cn("block whitespace-nowrap text-[12px] font-normal", now < before ? "text-edgreen" : "text-ink-subtle")} title="Place in the same months of the year before">was {before}</span> : null);
const yoy = (r: Rollup) => (r.revPrev > 0 ? `${r.growthPct >= 0 ? "+" : ""}${r.growthPct.toFixed(1)}%` : "—");
const growthTone = (r: Rollup) => (r.revPrev <= 0 ? "text-ink-subtle" : r.growthPct >= 0 ? "text-edgreen" : "text-edred");
