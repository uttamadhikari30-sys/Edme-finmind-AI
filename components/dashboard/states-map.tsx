"use client";

import India from "@svg-maps/india";

/** India, darker where more revenue comes from, with the leading states listed beside it. */
export default function StatesMap({ states, money }: { states: [string, number][]; money: (v: number) => string }) {
  const map = (India as any).default || India, by = new Map(states), max = states[0]?.[1] ?? 1;
  const fill = (name: string) => { const v = by.get(name) ?? 0; return v > 0 ? `color-mix(in oklab, var(--navy-3) ${Math.round(18 + 82 * Math.pow(v / max, 0.55))}%, rgb(var(--surface-rgb)))` : "rgb(var(--bg-2-rgb))"; };
  return (
    <div className="flex flex-wrap items-center gap-6">
      <svg viewBox={map.viewBox} className="h-[270px] w-auto max-w-full" role="img" aria-label={`Revenue by state. ${states.slice(0, 3).map(([n, v]) => `${n} ${money(v)}`).join(", ")}`}>
        {map.locations.map((l: any) => <path key={l.id} d={l.path} fill={fill(l.name)} stroke="rgb(var(--surface-rgb))" strokeWidth={0.7}><title>{`${l.name}: ${by.has(l.name) ? money(by.get(l.name)!) : "no revenue"}`}</title></path>)}
      </svg>
      <ol className="min-w-[190px] flex-1 divide-y divide-[var(--border-2)] text-[13px]">
        {states.slice(0, 7).map(([n, v]) => <li key={n} className="flex justify-between gap-3 py-2"><span className="text-ink">{n}</span><span className="font-mono text-ink">{money(v)}</span></li>)}
      </ol>
    </div>
  );
}
