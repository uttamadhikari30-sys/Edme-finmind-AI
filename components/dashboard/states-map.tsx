"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ChevronLeft } from "lucide-react";
import IndiaMap, { stateColour } from "@/components/geo/india-map";
import { added, brief, few } from "@/components/dashboard/mixes";
import { share, type Book } from "@/lib/dashboard-year";
import { cn } from "@/lib/utils";

/** India in relief with the leading states beside it. A state chosen on the map or in the list rises, and its revenue is
 *  shown by vertical and product line. The same state again, or "All states", goes back to the list. */
export default function StatesMap({ book, order, names, time, money, full }: {
  book: Book; /** The states by all their revenue, for colours that stay when a list is changed. */ order: string[]; /** The verticals by id. */ names: Map<string, string>;
  /** The months, such as "April to December 2026". */ time: string; money: (v: number) => string; /** This login can open the Sales Map. */ full: boolean;
}) {
  const [state, setState] = useState(""), [mark, setMark] = useState(""), [all, setAll] = useState(false), side = useRef<HTMLDivElement>(null);
  const states = added(book, "state"), values = Object.fromEntries(states), whole = book.reduce((t, b) => t + b.revenue, 0), place = states.findIndex(([n]) => n === state), here = values[state] ?? 0, most = 9;
  // The list and the detail take turns in one place, so the focus goes along.
  const go = (to: string) => { const from = state; setState(to); setMark(""); requestAnimationFrame(() => side.current?.querySelector<HTMLElement>(to ? "button" : `[data-state="${from}"]`)?.focus({ preventScroll: true })); };
  const rows = book.filter((b) => b.state === state), several = new Set(book.map((b) => b.unit)).size > 1, verticals = added(rows, "unit").map(([id, v]): [string, number] => [names.get(id) ?? "Closed vertical", v]);
  const swatch = (name: string, size: string) => <i aria-hidden className={cn("flex-shrink-0 rounded-[3px]", size)} style={{ background: stateColour(order, name) }} />;
  const part = (title: string, list: [string, number][]) => (
    <div className="min-w-0">
      <h4 className="border-b border-[var(--border-2)] pb-1.5 text-[12.5px] text-ink-subtle">{title}</h4>
      {few(list, several ? 4 : 8, "Others").map(([t, v], _, shown) => <p key={t} className="flex justify-between gap-3 border-b border-[var(--border-2)] py-1.5"><span className="truncate text-ink" title={t}>{brief(t, shown.map(([s]) => s))}</span><span className="whitespace-nowrap font-mono text-ink">{money(v)}</span></p>)}
    </div>
  );
  return (
    <div className="flex flex-wrap items-start gap-x-5 gap-y-4">
      <div className="mx-auto min-w-0 max-w-[320px] flex-[1_1_235px]">
        <IndiaMap card width={320} values={values} order={order} selected={state} mark={mark} onSelect={(n) => setState(n === state ? "" : n)} hint="Select a state for its detail" none="No revenue"
          label={`Revenue by state. ${states.slice(0, 3).map(([n, v]) => `${n} ${money(v)}`).join(", ")}`} tip={(n) => (values[n] ? { title: n, rows: [{ label: "Revenue", value: money(values[n]) }, { label: "Share", value: `${share(values[n], whole).toFixed(1)}%` }] } : { title: n, note: "No revenue" })} />
      </div>
      <div ref={side} className="min-w-[190px] flex-[1.2_1_190px] text-[13px]">
        {!state ? <>
          <ol className={cn("divide-y divide-[var(--border-2)]", all && "max-h-[340px] overflow-y-auto pr-1.5")}>
            {(all ? states : states.slice(0, most)).map(([n, v]) => <li key={n}><button type="button" data-state={n} onClick={() => go(n)} onPointerEnter={(e) => e.pointerType === "mouse" && setMark(n)} onPointerLeave={() => setMark("")} className="flex w-full items-center gap-2.5 py-2 text-left text-ink hover:text-navy">{swatch(n, "h-2.5 w-2.5")}<span className="flex-1">{n}</span><span className="font-mono">{money(v)}</span></button></li>)}
          </ol>
          {states.length > most && <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="mt-1 py-1 text-[12.5px] font-semibold text-navy hover:underline">{all ? "Leading states" : `All ${states.length} states`}</button>}
        </> : <>
          <button type="button" onClick={() => go("")} className="-ml-1 flex items-center gap-0.5 py-0.5 text-[12.5px] font-semibold text-navy hover:underline"><ChevronLeft className="h-4 w-4" aria-hidden />All states</button>
          <h4 className="mt-1.5 flex items-center gap-2 font-serif text-[19px] font-semibold leading-tight text-ink">{here > 0 && swatch(state, "h-3.5 w-3.5")}{state}</h4>
          {here > 0 ? <>
            <p className="mt-1.5 font-mono text-[19px] font-semibold text-ink">{money(here)}</p>
            <p className="mb-3.5 text-ink-muted">{share(here, whole).toFixed(1)}% of revenue, rank {place + 1} of {states.length}</p>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(180px,100%),1fr))] gap-x-5 gap-y-3.5">{several && part("Verticals", verticals)}{part("Product lines", added(rows, "product"))}</div>
          </> : <p className="mt-1 text-ink-muted">No revenue from this state, {time}.</p>}
          {full && <Link href={`/sales-map?state=${encodeURIComponent(state)}`} className="mt-3 inline-block text-[12.5px] font-semibold text-navy hover:underline">Open on the Sales Map</Link>}
        </>}
      </div>
    </div>
  );
}
