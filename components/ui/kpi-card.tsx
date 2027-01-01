import Stat, { Stats, type StatTone } from "@/components/ui/stat";

export type Kpi = {
  label: string;
  value: string;
  sub?: string;
  /** Change in per cent, shown with its sign before `sub`. */
  delta?: number;
  tone?: StatTone;
};

export function KpiStrip({ items }: { items: Kpi[] }) {
  return (
    <Stats>
      {items.map(({ label, value, sub, delta, tone }) => (
        <Stat
          key={label} label={label} tone={tone} value={value}
          sub={typeof delta === "number" && isFinite(delta) ? <><span className={`font-semibold ${delta >= 0 ? "text-edgreen" : "text-edred"}`}>{delta >= 0 ? "+" : ""}{delta.toFixed(1)}%</span> {sub}</> : sub}
        />
      ))}
    </Stats>
  );
}
