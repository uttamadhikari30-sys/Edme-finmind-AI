"use client";

import { useCurrency, formatCurrencyLakhs, compactLakhs } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { useCountUp } from "@/lib/ui/use-count-up";

type Tone = "navy" | "red" | "green" | "gold" | "purple";

export type DashKpi = {
  label: string;
  inrValue: number;
  rawDisplay?: string;
  isPercentage?: boolean;
  delta?: { value: number; tone: "up" | "down" | "flat" };
  sub?: string;
  tone: Tone;
  emoji?: string;
};

const TONE_TEXT: Record<Tone, string> = {
  navy:   "text-navy",
  red:    "text-edred",
  green:  "text-edgreen",
  gold:   "text-gold",
  purple: "text-edpurple",
};

const TONE_ACCENT: Record<Tone, string> = {
  navy:   "bg-gradient-to-r from-navy to-navy-500",
  red:    "bg-gradient-to-r from-edred to-pink-500",
  green:  "bg-gradient-to-r from-edgreen to-emerald-400",
  gold:   "bg-gradient-to-r from-gold to-amber-400",
  purple: "bg-gradient-to-r from-edpurple to-violet-400",
};

export default function DashboardKpisClient({ kpis }: { kpis: DashKpi[] }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5 mb-5 fm-stagger">
      {kpis.map((k, i) => (
        <KpiTile key={i} k={k} />
      ))}
    </div>
  );
}

function KpiTile({ k }: { k: DashKpi }) {
  const currency = useCurrency();
  // Animate the ₹ figure; percentages / "—" keep their raw display.
  const animate = !k.rawDisplay && isFinite(k.inrValue) && k.inrValue !== 0;
  const live = useCountUp(animate ? k.inrValue : 0);
  const display = k.rawDisplay
    ? k.rawDisplay
    : k.isPercentage
    ? compactLakhs(animate ? live : k.inrValue, currency)
    : formatCurrencyLakhs(animate ? live : k.inrValue, currency);

  return (
    <div className="relative rounded-2xl fm-glass fm-glass-hover overflow-hidden group">
      <div className={cn("absolute top-0 left-0 right-0 h-1", TONE_ACCENT[k.tone])} />
      {k.emoji && (
        <div className="absolute -right-2 -bottom-3 text-[80px] opacity-[0.05] pointer-events-none leading-none select-none group-hover:opacity-[0.09] transition-opacity">
          {k.emoji}
        </div>
      )}
      <div className="relative p-5">
        {k.emoji && (
          <div className="w-9 h-9 rounded-xl flex items-center justify-center text-[18px] mb-3 bg-card/70 border border-[var(--border)]">
            {k.emoji}
          </div>
        )}
        <div className="text-[10.5px] font-bold uppercase tracking-[1.2px] text-ink-subtle mb-2">{k.label}</div>
        <div className={cn("font-mono font-bold leading-[1] text-[28px] md:text-[30px] tabular", TONE_TEXT[k.tone])} style={{ letterSpacing: "-0.02em" }}>
          {display}
        </div>
        <div className="mt-3 flex items-center gap-2 flex-wrap min-h-[20px]">
          {k.delta && (
            <span
              className={cn(
                "text-[11px] font-bold px-2 py-0.5 rounded-md inline-flex items-center gap-1 shadow-sm",
                k.delta.tone === "down" ? "bg-edred text-white" : k.delta.tone === "flat" ? "bg-gold text-white" : "bg-edgreen text-white"
              )}
            >
              {k.delta.tone === "down" ? "▼" : k.delta.tone === "flat" ? "▶" : "▲"} {Math.abs(k.delta.value).toFixed(1)}%
            </span>
          )}
          {k.sub && <span className="text-[10.5px] text-ink-subtle">{k.sub}</span>}
        </div>
      </div>
    </div>
  );
}
