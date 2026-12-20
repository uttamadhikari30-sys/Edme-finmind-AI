"use client";

import { useMemo, useState } from "react";
import India from "@svg-maps/india";

export type StateVal = { revenue: number; gwp: number; growthPct: number; clients: number };

type Loc = { id: string; name: string; path: string };

/**
 * Clickable India choropleth — states shaded by revenue (brokerage), hover
 * tooltip, click to select (parent drills into the state). Brand green heat scale.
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

  const { min, max } = useMemo(() => {
    const vs = Object.values(values)
      .map((v) => v.revenue)
      .filter((v) => v > 0);
    return { min: vs.length ? Math.min(...vs) : 0, max: vs.length ? Math.max(...vs) : 1 };
  }, [values]);

  const cr = (n: number) => `₹${(n / 1e7).toLocaleString("en-IN", { maximumFractionDigits: 0 })} Cr`;

  function lerp(t: number) {
    // light mint → brand green → deep teal-navy
    const stops = [
      [233, 246, 239],
      [31, 164, 99],
      [8, 54, 46],
    ];
    const clamped = Math.max(0, Math.min(1, t));
    const seg = clamped < 0.5 ? 0 : 1;
    const lt = clamped < 0.5 ? clamped / 0.5 : (clamped - 0.5) / 0.5;
    const a = stops[seg];
    const b = stops[seg + 1];
    const c = a.map((x, i) => Math.round(x + (b[i] - x) * lt));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  }

  function color(name: string) {
    const v = values[name]?.revenue ?? 0;
    if (v <= 0) return "rgb(var(--surface-2-rgb))";
    const t = max > min ? (v - min) / (max - min) : 1;
    // gamma so mid-tier states still read as green, not washed out
    return lerp(Math.pow(t, 0.6));
  }

  const hv = hover ? values[hover.name] : null;

  return (
    <div className="relative w-full">
      <svg viewBox={map.viewBox} className="w-full h-auto" style={{ maxHeight: 560 }} role="img" aria-label="India sales map">
        {locations.map((loc) => {
          const has = (values[loc.name]?.revenue ?? 0) > 0;
          const isSel = selected === loc.name;
          return (
            <path
              key={loc.id}
              d={loc.path}
              fill={color(loc.name)}
              stroke={isSel ? "#C9A24A" : "#ffffff"}
              strokeWidth={isSel ? 2 : 0.5}
              style={{ cursor: has ? "pointer" : "default", transition: "fill .15s, stroke .15s" }}
              onMouseMove={(e) => {
                const rect = (e.currentTarget.ownerSVGElement!.parentElement as HTMLElement).getBoundingClientRect();
                setHover({ name: loc.name, x: e.clientX - rect.left, y: e.clientY - rect.top });
              }}
              onMouseLeave={() => setHover((h) => (h && h.name === loc.name ? null : h))}
              onClick={() => has && onSelect?.(loc.name)}
            />
          );
        })}
      </svg>

      {/* Tooltip */}
      {hover && hv && (
        <div
          className="pointer-events-none absolute z-20 rounded-lg bg-navy text-white px-3 py-2 shadow-lg text-[11.5px]"
          style={{ left: Math.min(hover.x + 12, 440), top: hover.y + 12, minWidth: 150 }}
        >
          <div className="font-bold text-[12.5px]">{hover.name}</div>
          <div className="mt-1 flex justify-between gap-4"><span className="text-white/60">Revenue</span><span className="font-mono">{cr(hv.revenue)}</span></div>
          <div className="flex justify-between gap-4"><span className="text-white/60">GWP</span><span className="font-mono">{cr(hv.gwp)}</span></div>
          <div className="flex justify-between gap-4"><span className="text-white/60">Share</span><span className="font-mono">{total > 0 ? ((hv.revenue / total) * 100).toFixed(1) : "0"}%</span></div>
          <div className="flex justify-between gap-4"><span className="text-white/60">Growth</span><span className={`font-mono ${hv.growthPct >= 0 ? "text-edgreen" : "text-edred"}`}>{hv.growthPct >= 0 ? "+" : ""}{hv.growthPct.toFixed(1)}%</span></div>
          <div className="flex justify-between gap-4"><span className="text-white/60">Clients</span><span className="font-mono">{hv.clients}</span></div>
        </div>
      )}

      {/* Legend */}
      <div className="mt-2 flex items-center gap-3 px-1">
        <span className="text-[10.5px] text-ink-subtle">Low</span>
        <div className="h-2.5 flex-1 rounded-full" style={{ background: "linear-gradient(90deg, rgb(233,246,239), rgb(31,164,99), rgb(8,54,46))" }} />
        <span className="text-[10.5px] text-ink-subtle">High revenue</span>
        <span className="ml-3 inline-flex items-center gap-1 text-[10.5px] text-ink-subtle"><span className="w-3 h-3 rounded-sm" style={{ background: "rgb(var(--surface-2-rgb))" }} /> No sales</span>
      </div>
    </div>
  );
}
