"use client";

import { useCountUp } from "@/lib/ui/use-count-up";

/**
 * Signature EBITDA-margin radial gauge — a 240° arc that sweeps to the live
 * margin as the centre number counts up. Colour shifts by band (green/gold/red),
 * with a target tick. Pure SVG, theme-aware.
 */
export default function MarginGauge({
  value,
  target = 20,
  max = 40,
  label = "EBITDA Margin",
}: {
  value: number;
  target?: number;
  max?: number;
  label?: string;
}) {
  const live = useCountUp(value, 1100);
  const R = 76;
  const CX = 100;
  const CY = 96;
  const START = 150; // degrees
  const SWEEP = 240; // total arc degrees
  const frac = Math.max(0, Math.min(1, live / max));

  const polar = (deg: number) => {
    const a = (deg * Math.PI) / 180;
    return [CX + R * Math.cos(a), CY + R * Math.sin(a)] as const;
  };
  // Arc goes clockwise from START over SWEEP degrees.
  const arcPath = (fromFrac: number, toFrac: number) => {
    const a0 = START + SWEEP * fromFrac;
    const a1 = START + SWEEP * toFrac;
    const [x0, y0] = polar(a0);
    const [x1, y1] = polar(a1);
    const large = a1 - a0 > 180 ? 1 : 0;
    return `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${R} ${R} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
  };

  const color = value >= target ? "#1FA463" : value >= target * 0.5 ? "#C8952A" : "#ED1B2F";
  const [tx, ty] = polar(START + SWEEP * Math.min(1, target / max));

  return (
    <div className="flex flex-col items-center justify-center h-full">
      <svg viewBox="0 0 200 150" className="w-full" style={{ maxWidth: 230 }}>
        <defs>
          <linearGradient id="gaugeGrad" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={color} stopOpacity="0.65" />
            <stop offset="100%" stopColor={color} />
          </linearGradient>
        </defs>
        {/* Track */}
        <path d={arcPath(0, 1)} fill="none" stroke="var(--border)" strokeWidth="12" strokeLinecap="round" />
        {/* Value */}
        <path d={arcPath(0, frac)} fill="none" stroke="url(#gaugeGrad)" strokeWidth="12" strokeLinecap="round" style={{ filter: `drop-shadow(0 0 8px ${color}66)` }} />
        {/* Target tick */}
        <circle cx={tx} cy={ty} r="3.5" fill="var(--text)" opacity="0.65" />
        {/* Centre value */}
        <text x={CX} y={CY - 6} textAnchor="middle" className="tabular" style={{ fill: color, fontSize: 34, fontWeight: 800, fontFamily: "var(--font-jetbrains)" }}>
          {live.toFixed(1)}%
        </text>
        <text x={CX} y={CY + 16} textAnchor="middle" style={{ fill: "var(--text-3)", fontSize: 10, fontWeight: 700, letterSpacing: 1 }}>
          TARGET {target}%
        </text>
      </svg>
      <div className="text-[10.5px] uppercase tracking-[1.5px] font-bold text-ink-subtle -mt-1">{label}</div>
    </div>
  );
}
