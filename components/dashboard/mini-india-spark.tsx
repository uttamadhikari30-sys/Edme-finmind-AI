"use client";

import Link from "next/link";
import { useMemo } from "react";
import India from "@svg-maps/india";

/** Compact India spark-map for the dashboard — states shaded by revenue, links
 *  through to the full Sales Map. Green heat scale, theme-aware. */
export default function MiniIndiaSpark({ values }: { values: Record<string, number> }) {
  const map = (India as any).default || India;
  const locations: { id: string; name: string; path: string }[] = map.locations;

  const { min, max } = useMemo(() => {
    const vs = Object.values(values).filter((v) => v > 0);
    return { min: vs.length ? Math.min(...vs) : 0, max: vs.length ? Math.max(...vs) : 1 };
  }, [values]);

  const top = useMemo(
    () => Object.entries(values).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 3),
    [values]
  );
  const cr = (v: number) => `₹${(v / 1e7).toLocaleString("en-IN", { maximumFractionDigits: 0 })} Cr`;

  function color(name: string) {
    const v = values[name] ?? 0;
    if (v <= 0) return "rgb(var(--surface-2-rgb))";
    const t = max > min ? Math.pow((v - min) / (max - min), 0.6) : 1;
    const stops = [[233, 246, 239], [31, 164, 99], [8, 54, 46]];
    const seg = t < 0.5 ? 0 : 1;
    const lt = t < 0.5 ? t / 0.5 : (t - 0.5) / 0.5;
    const a = stops[seg], b = stops[seg + 1];
    const c = a.map((x, i) => Math.round(x + (b[i] - x) * lt));
    return `rgb(${c[0]},${c[1]},${c[2]})`;
  }

  return (
    <Link href="/sales-map" className="group flex items-center gap-3 h-full" title="Open the full Sales Map">
      <svg viewBox={map.viewBox} className="h-full w-auto" style={{ maxHeight: 180 }} aria-label="Sales by state">
        {locations.map((loc) => (
          <path key={loc.id} d={loc.path} fill={color(loc.name)} stroke="rgb(var(--surface-rgb))" strokeWidth={0.5} />
        ))}
      </svg>
      <div className="min-w-0 flex-1">
        <div className="text-[10px] uppercase tracking-[1.5px] font-bold text-ink-subtle">Sales by state</div>
        <div className="mt-1 space-y-1">
          {top.map(([name, v]) => (
            <div key={name} className="flex items-center justify-between gap-2 text-[11.5px]">
              <span className="text-ink-muted truncate">{name}</span>
              <span className="font-mono text-edgreen font-semibold">{cr(v)}</span>
            </div>
          ))}
        </div>
        <div className="mt-1.5 text-[10.5px] text-navy font-semibold group-hover:underline">Open map →</div>
      </div>
    </Link>
  );
}
