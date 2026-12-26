"use client";

import { useMemo, useState } from "react";
import India from "@svg-maps/india";

export type StateVal = { revenue: number; gwp: number; growthPct: number; clients: number };

type Loc = { id: string; name: string; path: string };

// Distinct per-state palette — every state gets its own vivid colour (assigned
// by revenue rank so no two look the same). Size is read from the tooltip.
const PALETTE: number[][] = [
  [37, 99, 235], [249, 115, 22], [20, 184, 166], [139, 92, 246], [34, 197, 94], [239, 68, 68],
  [6, 182, 212], [234, 179, 8], [236, 72, 153], [59, 130, 246], [244, 63, 94], [16, 185, 129],
  [168, 85, 247], [245, 158, 11], [14, 165, 233], [132, 204, 22], [217, 70, 239], [251, 113, 133],
  [45, 212, 191], [96, 165, 250], [74, 222, 128], [192, 132, 252], [253, 186, 116], [52, 211, 153],
];
// States with no business yet = scope / white-space (warm sand → "opportunity").
const SCOPE: [number, number, number] = [206, 172, 112];
// Extrusion offsets (px) that give the map its 3-D thickness.
const EXTRUDE = [3, 6, 9, 12];

/**
 * Clickable 3-D India choropleth — states shaded by revenue on a vibrant heat
 * scale, no-business states shown as "scope", raised with an extruded relief
 * look (perspective tilt + thickness + shadow). Hover tooltip + click to drill.
 */
export default function IndiaSalesMap({
  values,
  selected,
  onSelect,
  total,
}: {
  values: Record<string, StateVal>;
  selected?: string | null;
  onSelect?: (state: string) => void;
  total: number;
}) {
  const map = (India as any).default || India;
  const locations: Loc[] = map.locations;
  const [hover, setHover] = useState<{ name: string; x: number; y: number } | null>(null);

  // Rank states with business by revenue → a unique palette colour each.
  const rankOf = useMemo(() => {
    const ranked = Object.entries(values)
      .filter(([, v]) => v.revenue > 0)
      .sort((a, b) => b[1].revenue - a[1].revenue)
      .map(([name]) => name);
    const m: Record<string, number> = {};
    ranked.forEach((name, i) => (m[name] = i));
    return m;
  }, [values]);

  const cr = (n: number) => `₹${(n / 1e7).toLocaleString("en-IN", { maximumFractionDigits: 0 })} Cr`;

  function topRgb(name: string): [number, number, number] {
    const v = values[name]?.revenue ?? 0;
    if (v <= 0) return SCOPE;
    return PALETTE[(rankOf[name] ?? 0) % PALETTE.length] as [number, number, number];
  }
  const rgb = ([r, g, b]: number[]) => `rgb(${r},${g},${b})`;
  const wall = ([r, g, b]: number[]) => `rgb(${Math.round(r * 0.42)},${Math.round(g * 0.42)},${Math.round(b * 0.42)})`;

  const hv = hover ? values[hover.name] : null;

  return (
    <div className="relative w-full">
      <div style={{ perspective: "1100px" }}>
        <div
          className="mx-auto"
          style={{ transform: "rotateX(15deg)", transformOrigin: "center 60%", filter: "drop-shadow(0 22px 26px rgba(0,0,0,0.45))", maxWidth: 640 }}
        >
          <svg viewBox={map.viewBox} className="w-full h-auto block" style={{ maxHeight: 780 }} role="img" aria-label="India sales map">
            {/* Extruded side walls (back → front) for 3-D thickness */}
            <g style={{ pointerEvents: "none" }}>
              {[...EXTRUDE].reverse().map((dy) => (
                <g key={dy} transform={`translate(0 ${dy})`}>
                  {locations.map((loc) => (
                    <path key={loc.id} d={loc.path} fill={wall(topRgb(loc.name))} />
                  ))}
                </g>
              ))}
            </g>
            {/* Top faces */}
            {locations.map((loc) => {
              const has = (values[loc.name]?.revenue ?? 0) > 0;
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

      {/* Tooltip (viewport-anchored so the 3-D tilt never offsets it) */}
      {hover && (
        <div
          className="pointer-events-none fixed z-50 rounded-lg bg-navy text-white px-3 py-2 shadow-lg text-[11.5px]"
          style={{ left: Math.min(hover.x + 14, (typeof window !== "undefined" ? window.innerWidth : 1200) - 180), top: hover.y + 14, minWidth: 150 }}
        >
          <div className="font-bold text-[12.5px]">{hover.name}</div>
          {hv ? (
            <>
              <div className="mt-1 flex justify-between gap-4"><span className="text-white/60">Revenue</span><span className="font-mono">{cr(hv.revenue)}</span></div>
              <div className="flex justify-between gap-4"><span className="text-white/60">GWP</span><span className="font-mono">{cr(hv.gwp)}</span></div>
              <div className="flex justify-between gap-4"><span className="text-white/60">Share</span><span className="font-mono">{total > 0 ? ((hv.revenue / total) * 100).toFixed(1) : "0"}%</span></div>
              <div className="flex justify-between gap-4"><span className="text-white/60">Growth</span><span className={`font-mono ${hv.growthPct >= 0 ? "text-edgreen" : "text-edred"}`}>{hv.growthPct >= 0 ? "+" : ""}{hv.growthPct.toFixed(1)}%</span></div>
              <div className="flex justify-between gap-4"><span className="text-white/60">Clients</span><span className="font-mono">{hv.clients}</span></div>
            </>
          ) : (
            <div className="mt-1 text-white/70" style={{ color: "#f0d9a8" }}>Untapped · no business placed</div>
          )}
        </div>
      )}

      {/* Legend */}
      <div className="mt-2 flex items-center gap-3 px-1 flex-wrap">
        <span className="inline-flex items-center gap-1">
          {[0, 1, 2, 3, 4, 5].map((i) => <span key={i} className="w-3 h-3 rounded-sm" style={{ background: rgb(PALETTE[i]) }} />)}
        </span>
        <span className="text-[11px] text-ink-subtle">Each state colour-coded · point to a state for revenue</span>
        <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-ink-subtle"><span className="w-3 h-3 rounded-sm" style={{ background: rgb(SCOPE) }} /> Untapped (no business placed)</span>
      </div>
    </div>
  );
}
