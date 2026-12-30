"use client";

import Stat, { type StatTone } from "@/components/ui/stat";
import { useCountUp } from "@/lib/ui/use-count-up";

export type Kpi = {
  label: string;
  value: string;
  sub?: string;
  /** Change in per cent, shown with its sign before `sub`. */
  delta?: number;
  tone?: StatTone;
  /** A number that counts up, in place of `value`. */
  count?: { to: number; format: (n: number) => string };
};

function CountValue({ c }: { c: NonNullable<Kpi["count"]> }) {
  const v = useCountUp(c.to);
  return <>{c.format(v)}</>;
}

/** Columns that divide the number of tiles, so that no row ends with one on its own. */
const COLUMNS: Record<number, string> = {
  3: "grid-cols-1 sm:grid-cols-3",
  5: "grid-cols-2 lg:grid-cols-5 [&>*:last-child]:col-span-2 lg:[&>*:last-child]:col-span-1",
  6: "grid-cols-2 md:grid-cols-3 2xl:grid-cols-6",
  12: "grid-cols-2 md:grid-cols-4 2xl:grid-cols-6",
};

export function KpiStrip({ items }: { items: Kpi[] }) {
  return (
    <div className={`fm-stagger grid gap-3 ${COLUMNS[items.length] ?? "grid-cols-2 lg:grid-cols-4"}`}>
      {items.map(({ label, value, sub, delta, tone, count }) => (
        <Stat
          key={label} label={label} tone={tone} value={count ? <CountValue c={count} /> : value}
          sub={typeof delta === "number" && isFinite(delta) ? <><span className={`font-semibold ${delta >= 0 ? "text-edgreen" : "text-edred"}`}>{delta >= 0 ? "+" : ""}{delta.toFixed(1)}%</span> {sub}</> : sub}
        />
      ))}
    </div>
  );
}
