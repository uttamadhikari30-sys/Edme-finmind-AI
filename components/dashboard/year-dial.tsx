"use client";

import { useMemo, useState } from "react";
import { formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import { ebitda, share, type Span, type Totals, type YearMonth } from "@/lib/dashboard-year";

const C = 250, R0 = 112, R1 = 205;

/** The year as a dial, April at the top. Each bar is a month's revenue: the light part
 *  is cost, the white tip is EBITDA, the red line is the AOP. Choosing a month sets the
 *  whole dashboard to it; with Shift the period runs up to that month. */
export default function YearDial({ months, totals, span, onChoose, title: name, sum, mode }: {
  months: YearMonth[]; totals: Totals[]; span: Span | null; onChoose: (m: number, extend?: boolean) => void; title: string; sum: Totals; mode: "actual" | "running" | "plan";
}) {
  const cur = useCurrency();
  const [peek, setPeek] = useState<number | null>(null);
  const money = (v: number) => formatCurrencyLakhs(v, cur);
  const max = Math.max(1, ...totals.flatMap((t) => [t.rev, t.exp, t.planRev]));
  const len = (v: number) => (Math.max(0, v) / max) * (R1 - R0);
  const seal = useMemo(() => ring(totals), [totals]);
  const show = peek === null ? sum : totals[peek], state = peek === null ? mode : months[peek].state;
  const plan = state === "plan" || state === "ahead", title = peek === null ? name : months[peek].label;
  const inside = (i: number) => !!span && i >= span[0] && i <= span[1];
  const profit = ebitda(show);

  return (
    <svg viewBox="0 0 500 500" className="mx-auto block w-full max-w-[500px]" role="group" aria-label="Months of the year">
      {seal.map((d, i) => <path key={i} d={d} fill="none" stroke="var(--on-deep)" strokeOpacity={0.5} strokeWidth={0.7} />)}
      {months.map((m, i) => {
        const t = totals[i], a = i * (360 / months.length), on = peek !== null ? peek === i : span ? inside(i) : m.state === "done";
        const cost = len(Math.min(t.exp, t.rev)), rev = len(t.rev), over = len(t.exp) - rev, p = len(t.planRev);
        const rad = ((a - 90) * Math.PI) / 180, lx = Math.round(C + 229 * Math.cos(rad)), ly = Math.round(C + 229 * Math.sin(rad)); // whole numbers: server and browser differ in the last digit
        const say = m.state === "ahead" ? `${m.label}, AOP ${money(t.planRev)}` : `${m.label}${m.state === "running" ? ", still running" : ""}, revenue ${money(t.rev)}, AOP ${money(t.planRev)}, EBITDA ${money(ebitda(t))}`;
        return (
          <g key={m.label} role="button" tabIndex={0} aria-label={say} aria-pressed={inside(i)} className="fm-dial-month cursor-pointer outline-none"
            onClick={(e) => onChoose(i, e.shiftKey)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onChoose(i, e.shiftKey); } }}
            onMouseEnter={() => setPeek(i)} onMouseLeave={() => setPeek(null)} onFocus={() => setPeek(i)} onBlur={() => setPeek(null)}>
            <g transform={`rotate(${a} ${C} ${C})`} opacity={on ? 1 : 0.42} style={{ transition: "opacity .2s" }}>
              <path d={`M${C - 29} ${C - R0} L${C - 60} ${C - 238} L${C + 60} ${C - 238} L${C + 29} ${C - R0}Z`} fill="transparent" />
              {m.state === "ahead" ? (
                <rect x={C - 12} y={C - R0 - p} width={24} height={p} fill="#fff" opacity={0.12} rx={2} />
              ) : (
                <>
                  <rect x={C - 12} y={C - R0 - cost} width={24} height={cost} fill="var(--cost-deep)" rx={rev > cost ? 0 : 3} className="fm-dial-bar" />
                  {rev - cost > 2 && <rect x={C - 12} y={C - R0 - rev} width={24} height={rev - cost - 2} fill="var(--earn)" rx={3} className="fm-dial-bar" />}
                  {over > 1 && <rect x={C - 11} y={C - R0 - rev - over} width={22} height={over} fill="none" stroke="#ffab9c" strokeWidth={1.5} rx={3} />}
                </>
              )}
              {/* Thick beside the bar, a hairline across it, so it never hides the EBITDA tip. */}
              {p > 0 && <path d={`M${C - 21} ${C - R0 - p}h7M${C + 14} ${C - R0 - p}h7`} stroke="var(--target)" strokeWidth={3.5} strokeLinecap="round" />}
              {p > 0 && <line x1={C - 14} x2={C + 14} y1={C - R0 - p} y2={C - R0 - p} stroke={m.state === "ahead" ? "var(--target)" : "var(--brand)"} strokeWidth={1.5} />}
            </g>
            <text x={lx} y={ly} textAnchor="middle" dominantBaseline="central" fill="#fff" opacity={inside(i) ? 1 : 0.78} style={{ fontSize: 15, fontWeight: inside(i) ? 700 : 500 }}>{m.label.split(" ")[0]}</text>
            {inside(i) && <circle cx={Math.round(C + 247 * Math.cos(rad))} cy={Math.round(C + 247 * Math.sin(rad))} r={2.5} fill="var(--earn)" />}
          </g>
        );
      })}
      <g textAnchor="middle" pointerEvents="none" aria-hidden>
        <text x={C} y={C - 46} fill="#fff" opacity={0.78} style={{ fontSize: 15, fontWeight: 500 }}>{title}</text>
        <text x={C} y={C - 9} fill="#fff" style={{ fontSize: size(money(plan ? show.planRev : show.rev)), fontWeight: 650, fontFamily: "var(--font-cormorant)" }}>{money(plan ? show.planRev : show.rev)}</text>
        {!plan && show.planRev > 0 && <text x={C} y={C + 15} fill="#fff" opacity={0.78} style={{ fontSize: 14.5 }}>AOP {money(show.planRev)}</text>}
        <text x={C} y={C + 39} fill={plan ? "#fff" : profit < 0 ? "#ffab9c" : "var(--earn)"} style={{ fontSize: 16, fontWeight: 600, fontFamily: "var(--font-cormorant)" }}>
          {plan ? "AOP, upcoming" : `EBITDA ${profit < 0 ? "loss " : ""}${money(Math.abs(profit))}`}
        </text>
        {!plan && <text x={C} y={C + 60} fill="#fff" opacity={0.78} style={{ fontSize: 14 }}>{state === "running" ? "Month in progress" : `${share(profit, show.rev).toFixed(1)}% margin`}</text>}
      </g>
    </svg>
  );
}

const size = (s: string) => (s.length > 14 ? 22 : s.length > 11 ? 27 : 32);

/** The engraved ring round the centre. Its waves swell with each month's margin, so no
 *  two companies, or years, draw the same one. */
function ring(totals: Totals[]): string[] {
  const n = totals.length || 12, steps = 720;
  const m = totals.map((t) => Math.max(0, Math.min(1, share(ebitda(t), t.rev) / 30)));
  return [0, 1, 2, 3].map((k) => {
    let d = "";
    for (let s = 0; s <= steps; s++) {
      const f = (s / steps) * n, i = Math.floor(f) % n, u = f - Math.floor(f), w = (1 - Math.cos(u * Math.PI)) / 2;
      const amp = 2 + 9 * ((m[i] ?? 0) * (1 - w) + (m[(i + 1) % n] ?? 0) * w), th = (s / steps) * 2 * Math.PI;
      const r = 98 + amp * Math.sin(60 * th + (k * Math.PI) / 2), a = th - Math.PI / 2;
      d += `${s ? "L" : "M"}${(C + r * Math.cos(a)).toFixed(1)} ${(C + r * Math.sin(a)).toFixed(1)}`;
    }
    return d;
  });
}
