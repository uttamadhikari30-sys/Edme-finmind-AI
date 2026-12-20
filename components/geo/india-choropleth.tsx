"use client";

import { useMemo, useState } from "react";
import India from "@svg-maps/india";

type Loc = { id: string; name: string; path: string };
type Stop = [number, number, number];

/**
 * Generic India choropleth — colour states by a numeric value, show a custom
 * tooltip, and click to select. Reusable for sales, opportunity, anything.
 */
export default function IndiaChoropleth({
  values,
  tooltip,
  selected,
  onSelect,
  scale = "green",
  legendLow = "Low",
  legendHigh = "High",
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

  const { min, max } = useMemo(() => {
    const vs = Object.values(values).filter((v) => v > 0);
    return { min: vs.length ? Math.min(...vs) : 0, max: vs.length ? Math.max(...vs) : 1 };
  }, [values]);

  const STOPS: Record<string, Stop[]> = {
    green: [[233, 246, 239], [31, 164, 99], [8, 54, 46]],
    violet: [[238, 236, 252], [124, 92, 246], [43, 27, 109]],
  };
  const grad: Record<string, string> = {
    green: "linear-gradient(90deg, rgb(233,246,239), rgb(31,164,99), rgb(8,54,46))",
    violet: "linear-gradient(90deg, rgb(238,236,252), rgb(124,92,246), rgb(43,27,109))",
  };

  function colorAt(t: number) {
    const stops = STOPS[scale];
    const c = Math.max(0, Math.min(1, t));
    const seg = c < 0.5 ? 0 : 1;
    const lt = c < 0.5 ? c / 0.5 : (c - 0.5) / 0.5;
    const a = stops[seg];
    const b = stops[seg + 1];
    const out = a.map((x, i) => Math.round(x + (b[i] - x) * lt));
    return `rgb(${out[0]},${out[1]},${out[2]})`;
  }
  function color(name: string) {
    const v = values[name] ?? 0;
    if (v <= 0) return "rgb(var(--surface-2-rgb))";
    const t = max > min ? (v - min) / (max - min) : 1;
    return colorAt(Math.pow(t, 0.6));
  }

  const tip = hover && tooltip ? tooltip(hover.name) : null;

  return (
    <div className="relative w-full">
      <svg viewBox={map.viewBox} className="w-full h-auto" style={{ maxHeight: 540 }} role="img" aria-label="India opportunity map">
        {locations.map((loc) => {
          const has = (values[loc.name] ?? 0) > 0;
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

      {tip && (
        <div className="pointer-events-none absolute z-20 rounded-lg bg-navy text-white px-3 py-2 shadow-lg text-[11.5px]" style={{ left: Math.min(hover!.x + 12, 420), top: hover!.y + 12, minWidth: 160 }}>
          <div className="font-bold text-[12.5px]">{tip.title}</div>
          {tip.rows.map((r, i) => (
            <div key={i} className="mt-0.5 flex justify-between gap-4">
              <span className="text-white/60">{r.label}</span>
              <span className={`font-mono ${r.tone ?? ""}`}>{r.value}</span>
            </div>
          ))}
        </div>
      )}

      <div className="mt-2 flex items-center gap-3 px-1">
        <span className="text-[10.5px] text-ink-subtle">{legendLow}</span>
        <div className="h-2.5 flex-1 rounded-full" style={{ background: grad[scale] }} />
        <span className="text-[10.5px] text-ink-subtle">{legendHigh}</span>
        <span className="ml-3 inline-flex items-center gap-1 text-[10.5px] text-ink-subtle"><span className="w-3 h-3 rounded-sm" style={{ background: "rgb(var(--surface-2-rgb))" }} /> No data</span>
      </div>
    </div>
  );
}
