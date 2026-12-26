"use client";

import { useMemo, useState } from "react";
import India from "@svg-maps/india";

type Loc = { id: string; name: string; path: string };

// Distinct per-state palette — every state its own vivid colour (by value rank).
const PALETTE: number[][] = [
  [37, 99, 235], [249, 115, 22], [20, 184, 166], [139, 92, 246], [34, 197, 94], [239, 68, 68],
  [6, 182, 212], [234, 179, 8], [236, 72, 153], [59, 130, 246], [244, 63, 94], [16, 185, 129],
  [168, 85, 247], [245, 158, 11], [14, 165, 233], [132, 204, 22], [217, 70, 239], [251, 113, 133],
  [45, 212, 191], [96, 165, 250], [74, 222, 128], [192, 132, 252], [253, 186, 116], [52, 211, 153],
];
const SCOPE: [number, number, number] = [206, 172, 112]; // scope / white-space
const EXTRUDE = [3, 6, 9, 12];

/**
 * Generic 3-D India choropleth — distinct colour per state (by value rank),
 * raised relief look (tilt + extruded thickness + shadow), custom tooltip,
 * click to select. Reused for sales & opportunity.
 */
export default function IndiaChoropleth({
  values,
  tooltip,
  selected,
  onSelect,
}: {
  values: Record<string, number>;
  tooltip?: (state: string) => { title: string; rows: { label: string; value: string; tone?: string }[] } | null;
  selected?: string | null;
  onSelect?: (state: string) => void;
  scale?: "green" | "violet";
  legendLow?: string;
  legendHigh?: string;
}) {
  const map = (India as any).default || India;
  const locations: Loc[] = map.locations;
  const [hover, setHover] = useState<{ name: string; x: number; y: number } | null>(null);

  const rankOf = useMemo(() => {
    const ranked = Object.entries(values)
      .filter(([, v]) => v > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name);
    const m: Record<string, number> = {};
    ranked.forEach((name, i) => (m[name] = i));
    return m;
  }, [values]);

  function topRgb(name: string): [number, number, number] {
    const v = values[name] ?? 0;
    if (v <= 0) return SCOPE;
    return PALETTE[(rankOf[name] ?? 0) % PALETTE.length] as [number, number, number];
  }
  const rgb = ([r, g, b]: number[]) => `rgb(${r},${g},${b})`;
  const wall = ([r, g, b]: number[]) => `rgb(${Math.round(r * 0.42)},${Math.round(g * 0.42)},${Math.round(b * 0.42)})`;

  const tip = hover && tooltip ? tooltip(hover.name) : null;

  return (
    <div className="relative w-full">
      <div style={{ perspective: "1100px" }}>
        <div className="mx-auto" style={{ transform: "rotateX(15deg)", transformOrigin: "center 60%", filter: "drop-shadow(0 22px 26px rgba(0,0,0,0.45))", maxWidth: 620 }}>
          <svg viewBox={map.viewBox} className="w-full h-auto block" style={{ maxHeight: 760 }} role="img" aria-label="India opportunity map">
            <g style={{ pointerEvents: "none" }}>
              {[...EXTRUDE].reverse().map((dy) => (
                <g key={dy} transform={`translate(0 ${dy})`}>
                  {locations.map((loc) => <path key={loc.id} d={loc.path} fill={wall(topRgb(loc.name))} />)}
                </g>
              ))}
            </g>
            {locations.map((loc) => {
              const isSel = selected === loc.name;
              return (
                <path
                  key={loc.id}
                  d={loc.path}
                  fill={rgb(topRgb(loc.name))}
                  stroke={isSel ? "#ffffff" : "rgba(255,255,255,0.7)"}
                  strokeWidth={isSel ? 2 : 0.6}
                  style={{ cursor: "pointer", transition: "fill .15s, stroke .15s" }}
                  onMouseMove={(e) => setHover({ name: loc.name, x: e.clientX, y: e.clientY })}
                  onMouseLeave={() => setHover((h) => (h && h.name === loc.name ? null : h))}
                  onClick={() => onSelect?.(loc.name)}
                />
              );
            })}
          </svg>
        </div>
      </div>

      {tip && (
        <div className="pointer-events-none fixed z-50 rounded-lg bg-navy text-white px-3 py-2 shadow-lg text-[11.5px]" style={{ left: Math.min(hover!.x + 14, (typeof window !== "undefined" ? window.innerWidth : 1200) - 180), top: hover!.y + 14, minWidth: 160 }}>
          <div className="font-bold text-[12.5px]">{tip.title}</div>
          {tip.rows.map((r, i) => (
            <div key={i} className="mt-0.5 flex justify-between gap-4">
              <span className="text-white/60">{r.label}</span>
              <span className={`font-mono ${r.tone ?? ""}`}>{r.value}</span>
            </div>
          ))}
        </div>
      )}

      <div className="mt-2 flex items-center gap-3 px-1 flex-wrap">
        <span className="inline-flex items-center gap-1">
          {[0, 1, 2, 3, 4, 5].map((i) => <span key={i} className="w-3 h-3 rounded-sm" style={{ background: rgb(PALETTE[i]) }} />)}
        </span>
        <span className="text-[11px] text-ink-subtle">Each state colour-coded · point to a state for details</span>
        <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-ink-subtle"><span className="w-3 h-3 rounded-sm" style={{ background: rgb(SCOPE) }} /> Untapped market</span>
      </div>
    </div>
  );
}
