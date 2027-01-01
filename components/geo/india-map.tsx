"use client";

import { useMemo, useState } from "react";
import India from "@svg-maps/india";

type Loc = { id: string; name: string; path: string };
export type Tip = { title: string; rows?: { label: string; value: string; tone?: string }[]; /** A sentence instead of figures. */ note?: string };

const MAP: { viewBox: string; locations: Loc[] } = (India as any).default || India;
/** Every state and union territory on the map. */
export const STATES = MAP.locations.map((l) => l.name);

// A colour of its own for each state, so that no two look the same, and sand for a state without a value.
const PALETTE = [
  [37, 99, 235], [249, 115, 22], [20, 184, 166], [139, 92, 246], [34, 197, 94], [239, 68, 68],
  [6, 182, 212], [234, 179, 8], [236, 72, 153], [59, 130, 246], [244, 63, 94], [16, 185, 129],
  [168, 85, 247], [245, 158, 11], [14, 165, 233], [132, 204, 22], [217, 70, 239], [251, 113, 133],
  [45, 212, 191], [96, 165, 250], [74, 222, 128], [192, 132, 252], [253, 186, 116], [52, 211, 153],
], SAND = [206, 172, 112];
const rgb = (c: number[]) => `rgb(${c.join(",")})`, wall = (c: number[]) => rgb(c.map((v) => Math.round(v * 0.42)));
const colour = (order: string[], name: string) => { const i = order.indexOf(name); return i < 0 ? SAND : PALETTE[i % PALETTE.length]; };
/** The colour of a state on the map, for a list beside it. */
export const stateColour = (order: string[], name: string) => rgb(colour(order, name));

/** India in relief: tilted, with a thickness and a shadow. A state shows its figures under the mouse and is chosen by a
 *  click. On a card of the dashboard the chosen state rises out of the map. */
export default function IndiaMap({ values, order, tip, selected, mark, onSelect, label, width = 640, hint, none, card = false }: {
  values: Record<string, number>; /** The states in the order that gives them their colours. Without it they follow their values. */ order?: string[];
  tip?: (state: string) => Tip | null; selected?: string | null; /** A state to point out, such as the one under the mouse in a list. */ mark?: string; onSelect?: (state: string) => void;
  label: string; width?: number; /** Below the map. */ hint: string; /** What a state in sand is. */ none: string; card?: boolean;
}) {
  const [hover, setHover] = useState<{ name: string; x: number; y: number } | null>(null);
  const names = useMemo(() => order ?? Object.entries(values).filter(([n, v]) => v > 0 && STATES.includes(n)).sort((a, b) => b[1] - a[1]).map(([n]) => n), [order, values]);
  const of = (name: string) => ((values[name] ?? 0) > 0 ? colour(names, name) : SAND), said = hover && tip?.(hover.name), deep = card ? [4, 8, 12, 16] : [3, 6, 9, 12], up = 14;
  const at = (name?: string | null) => MAP.locations.find((l) => l.name === name), raised = card ? at(selected) : undefined, marked = at(mark || (card ? hover?.name : ""));
  const acts = (name: string) => ({
    style: { cursor: "pointer", transition: "fill .15s, stroke .15s" }, onClick: () => onSelect?.(name),
    onPointerMove: (e: React.PointerEvent) => e.pointerType === "mouse" && setHover({ name, x: e.clientX, y: e.clientY }), onPointerLeave: () => setHover((h) => (h?.name === name ? null : h)),
  });
  return (
    <div className="relative w-full">
      <div style={{ perspective: card ? "620px" : "1100px" }}>
        <div className="mx-auto" style={{ transform: `rotateX(${card ? 20 : 15}deg)`, transformOrigin: "center 60%", filter: card ? "drop-shadow(0 12px 13px rgba(0,0,0,0.34))" : "drop-shadow(0 22px 26px rgba(0,0,0,0.45))", maxWidth: width, marginTop: card ? -20 : undefined }}>
          <svg viewBox={MAP.viewBox} className="block h-auto w-full overflow-visible" role="img" aria-label={label}>
            {/* The walls, from the back to the front */}
            <g style={{ pointerEvents: "none" }}>
              {[...deep].reverse().map((dy) => <g key={dy} transform={`translate(0 ${dy})`}>{MAP.locations.map((l) => <path key={l.id} d={l.path} fill={wall(of(l.name))} />)}</g>)}
            </g>
            {MAP.locations.map((l) => { const on = selected === l.name; return <path key={l.id} d={l.path} fill={rgb(of(l.name))} stroke={on ? "#ffffff" : "rgba(255,255,255,0.7)"} strokeWidth={on ? 2 : 0.6} {...acts(l.name)} />; })}
            {marked && marked !== raised && <path d={marked.path} fill="none" stroke="#ffffff" strokeWidth={3} strokeLinejoin="round" style={{ pointerEvents: "none" }} />}
            {raised && (
              <g key={raised.id} className="fm-rise">
                {[0, 3, 6, 9, 12].map((dy) => <path key={dy} d={raised.path} transform={`translate(0 ${-dy})`} fill={wall(of(raised.name))} style={{ pointerEvents: "none" }} />)}
                <path d={raised.path} transform={`translate(0 ${-up})`} fill={rgb(of(raised.name))} stroke="#ffffff" strokeWidth={2.4} strokeLinejoin="round" {...acts(raised.name)} />
              </g>
            )}
          </svg>
        </div>
      </div>

      {/* Placed in the window, so that the tilt never moves it */}
      {said && (
        <div className="pointer-events-none fixed z-50 rounded-lg bg-navy px-3 py-2 text-[12px] text-white shadow-lg" style={{ left: Math.min(hover!.x + 14, (typeof window !== "undefined" ? window.innerWidth : 1200) - 180), top: hover!.y + 14, minWidth: 160 }}>
          <div className="text-[12.5px] font-bold">{said.title}</div>
          {said.rows?.map((r) => <div key={r.label} className="mt-0.5 flex justify-between gap-4"><span className="text-white/60">{r.label}</span><span className={`font-mono ${r.tone ?? ""}`}>{r.value}</span></div>)}
          {said.note && <div className="mt-1" style={{ color: "#f0d9a8" }}>{said.note}</div>}
        </div>
      )}

      <div className={`flex flex-wrap items-center gap-3 px-1 text-[12px] text-ink-subtle ${card ? "mt-3.5 justify-center" : "mt-2"}`}>
        {!card && <span className="inline-flex items-center gap-1">{PALETTE.slice(0, 6).map((c, i) => <span key={i} className="h-3 w-3 rounded-sm" style={{ background: rgb(c) }} />)}</span>}
        <span>{hint}</span>
        <span className={`inline-flex items-center gap-1 ${card ? "" : "ml-auto"}`}><span className="h-3 w-3 rounded-sm" style={{ background: rgb(SAND) }} /> {none}</span>
      </div>
    </div>
  );
}
