"use client";

import { Card, CardBody } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { useCountUp } from "@/lib/ui/use-count-up";

export type Kpi = {
  label: string;
  value: string;
  sub?: string;
  delta?: number; // e.g. YoY %; omit to hide
  deltaSuffix?: string;
  goodUp?: boolean; // whether an up move is favourable (default true)
  tone?: "navy" | "green" | "gold" | "red" | "purple";
  /** Optional: animate a number count-up instead of the static value string. */
  count?: { to: number; format: (n: number) => string };
};

const TONE: Record<NonNullable<Kpi["tone"]>, string> = {
  navy: "text-navy",
  green: "text-edgreen",
  gold: "text-gold",
  red: "text-edred",
  purple: "text-[#8b5cf6]",
};
const ACCENT: Record<NonNullable<Kpi["tone"]>, string> = {
  navy: "navy",
  green: "green",
  gold: "gold",
  red: "red",
  purple: "purple",
};

function CountValue({ c }: { c: NonNullable<Kpi["count"]> }) {
  const v = useCountUp(c.to);
  return <>{c.format(v)}</>;
}

export function KpiCard({ label, value, sub, delta, deltaSuffix = "%", goodUp = true, tone = "navy", count }: Kpi) {
  const hasDelta = typeof delta === "number" && isFinite(delta);
  const up = (delta ?? 0) >= 0;
  const favorable = up === goodUp;
  return (
    <Card className="relative fm-glass-hover">
      <span className={cn("kpi-accent", ACCENT[tone])} />
      <CardBody className="py-3 px-4">
        <div className="text-[10px] uppercase tracking-[1.5px] text-ink-subtle font-bold truncate">{label}</div>
        <div className={cn("font-mono text-[18px] font-bold mt-1 tabular whitespace-nowrap", TONE[tone])}>
          {count ? <CountValue c={count} /> : value}
        </div>
        <div className="flex items-center gap-2 mt-0.5">
          {hasDelta && (
            <span className={cn("text-[11px] font-semibold", favorable ? "text-edgreen" : "text-edred")}>
              {up ? "▲" : "▼"} {Math.abs(delta!).toFixed(1)}
              {deltaSuffix}
            </span>
          )}
          {sub && <span className="text-[10.5px] text-ink-subtle truncate">{sub}</span>}
        </div>
      </CardBody>
    </Card>
  );
}

export function KpiStrip({ items, cols = 4 }: { items: Kpi[]; cols?: number }) {
  // Columns shrink no further than a full ₹ figure needs, so values never clip.
  const min = `max(190px, calc((100% - ${(cols - 1) * 12}px) / ${cols}))`;
  return <div className="grid gap-3 fm-stagger" style={{ gridTemplateColumns: `repeat(auto-fit, minmax(${min}, 1fr))` }}>{items.map((k) => <KpiCard key={k.label} {...k} />)}</div>;
}
