"use client";

import { useMemo, useRef, useState } from "react";
import { formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import { ebitda, share, type Span, type Totals, type YearMonth } from "@/lib/dashboard-year";
import { cn } from "@/lib/utils";

const C = 250, R0 = 112, R1 = 205;

/** The year as a dial, April at the top. Each bar is a month's revenue: the light part
 *  is cost, the white tip is EBITDA, the red line is the AOP. Choosing a month sets the
 *  whole dashboard to it; with Shift the period runs up to that month. */
export default function YearDial({ months, totals, span, onChoose, title: name, sum, mode, trial }: {
  months: YearMonth[]; totals: Totals[]; span: Span | null; onChoose: (m: number, extend?: boolean) => void; title: string; sum: Totals; mode: "actual" | "running" | "plan";
  /** The year-end what-if: the open months can be drawn to another revenue, and the centre shows the year. */
  trial?: { least: (i: number) => number; set: (i: number, v: number) => void; reset: (i: number) => void; top: number };
}) {
  const cur = useCurrency();
  const [peek, setPeek] = useState<number | null>(null);
  const money = (v: number) => formatCurrencyLakhs(v, cur);
  const max = Math.max(1, trial?.top ?? 0, ...totals.flatMap((t) => [t.rev, t.exp, t.planRev]));
  const svg = useRef<SVGSVGElement>(null), held = useRef<{ i: number; max: number } | null>(null);
  const step = 10 ** Math.max(0, Math.floor(Math.log10(max)) - 2), tidy = (i: number, v: number, top: number) => Math.max(trial!.least(i), Math.min(top, Math.round(v / step) * step));
  // How far along the month's own line the pointer is.
  const draw = (e: React.PointerEvent) => {
    const h = held.current, m = svg.current?.getScreenCTM();
    if (!h || !m || !trial) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse()), rad = ((h.i * (360 / months.length) - 90) * Math.PI) / 180;
    trial.set(h.i, tidy(h.i, (((p.x - C) * Math.cos(rad) + (p.y - C) * Math.sin(rad) - R0) / (R1 - R0)) * h.max, h.max));
  };
  const len = (v: number) => (Math.max(0, v) / max) * (R1 - R0);
  const seal = useMemo(() => ring(totals), [totals]);
  const show = peek === null || trial ? sum : totals[peek], state = trial ? "actual" : peek === null ? mode : months[peek].state;
  const plan = state === "plan" || state === "ahead", title = peek === null || trial ? name : months[peek].label;
  // At rest the centre gives the achievement; the amounts are beside the dial.
  const rest = peek === null && !trial && mode === "actual" && sum.planRev > 0, closed = months.filter((m) => m.state === "done").length;
  const inside = (i: number) => !!span && i >= span[0] && i <= span[1];
  const profit = ebitda(show);

  return (
    <svg ref={svg} viewBox="0 0 500 500" className="mx-auto block w-full max-w-[500px]" role="group" aria-label="Months of the year">
      {seal.map((d, i) => <path key={i} d={d} fill="none" stroke="var(--on-deep)" strokeOpacity={0.5} strokeWidth={0.7} />)}
      {months.map((m, i) => {
        const t = totals[i], a = i * (360 / months.length), open = !!trial && m.state !== "done", on = trial ? open : peek !== null ? peek === i : span ? inside(i) : m.state === "done";
        const cost = len(Math.min(t.exp, t.rev)), rev = len(t.rev), over = len(t.exp) - rev, p = len(t.planRev);
        const rad = ((a - 90) * Math.PI) / 180, lx = Math.round(C + 229 * Math.cos(rad)), ly = Math.round(C + 229 * Math.sin(rad)); // whole numbers: server and browser differ in the last digit
        const say = m.state === "ahead" ? `${m.label}, AOP ${money(t.planRev)}` : `${m.label}${m.state === "running" ? ", still running" : m.state === "due" ? ", not posted yet" : ""}, revenue ${money(t.rev)}, AOP ${money(t.planRev)}, EBITDA ${money(ebitda(t))}`;
        return (
          <g key={m.label} className={cn("fm-dial-month outline-none", open ? "cursor-grab active:cursor-grabbing" : !trial && "cursor-pointer")} style={open ? { touchAction: "none" } : undefined}
            {...(open ? {
              role: "slider", tabIndex: 0, "aria-label": `Revenue in ${m.label}`, "aria-valuemin": Math.round(trial!.least(i)), "aria-valuemax": Math.round(max), "aria-valuenow": Math.round(t.rev), "aria-valuetext": `${money(t.rev)}, AOP ${money(t.planRev)}`,
              onPointerDown: (e: React.PointerEvent<SVGGElement>) => { e.currentTarget.setPointerCapture(e.pointerId); held.current = { i, max }; draw(e); },
              onPointerMove: draw, onPointerUp: () => { held.current = null; }, onPointerCancel: () => { held.current = null; },
              onKeyDown: (e: React.KeyboardEvent) => {
                const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key];
                if (by) { e.preventDefault(); trial!.set(i, tidy(i, t.rev + by * step, max)); } else if (e.key === "Home") { e.preventDefault(); trial!.reset(i); }
              },
            } : trial ? {} : {
              role: "button", tabIndex: 0, "aria-label": say, "aria-pressed": inside(i), onClick: (e: React.MouseEvent) => onChoose(i, e.shiftKey),
              onKeyDown: (e: React.KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onChoose(i, e.shiftKey); } },
            })}
            onMouseEnter={() => setPeek(i)} onMouseLeave={() => setPeek(null)} onFocus={() => setPeek(i)} onBlur={() => setPeek(null)}>
            <g transform={`rotate(${a} ${C} ${C})`} opacity={on ? 1 : 0.42} style={{ transition: "opacity .2s" }}>
              <path d={`M${C - 29} ${C - R0} L${C - 60} ${C - 238} L${C + 60} ${C - 238} L${C + 29} ${C - R0}Z`} fill="transparent" />
              {m.state === "ahead" && !trial ? (
                <rect x={C - 12} y={C - R0 - p} width={24} height={p} fill="#fff" opacity={0.12} rx={2} />
              ) : (
                <>
                  <rect x={C - 12} y={C - R0 - cost} width={24} height={cost} fill="var(--cost-deep)" rx={rev > cost ? 0 : 3} className="fm-dial-bar" />
                  {rev - cost > 2 && <rect x={C - 12} y={C - R0 - rev} width={24} height={rev - cost - 2} fill="var(--earn)" rx={3} className="fm-dial-bar" />}
                  {over > 1 && <rect x={C - 11} y={C - R0 - rev - over} width={22} height={over} fill="none" stroke="var(--loss-deep)" strokeWidth={1.5} rx={3} />}
                </>
              )}
              {/* Thick beside the bar, a hairline across it, so it never hides the EBITDA tip. */}
              {p > 0 && <path d={`M${C - 21} ${C - R0 - p}h7M${C + 14} ${C - R0 - p}h7`} stroke="var(--target)" strokeWidth={3.5} strokeLinecap="round" />}
              {p > 0 && <line x1={C - 14} x2={C + 14} y1={C - R0 - p} y2={C - R0 - p} stroke={m.state === "ahead" && !trial ? "var(--target)" : "var(--brand)"} strokeWidth={1.5} />}
              {open && <circle cx={C} cy={C - R0 - rev} r={10} fill="var(--earn)" stroke="var(--deep-2)" strokeWidth={3} />}
            </g>
            <text x={lx} y={ly} textAnchor="middle" dominantBaseline="central" fill="#fff" opacity={inside(i) ? 1 : 0.78} style={{ fontSize: 15, fontWeight: inside(i) ? 700 : 500 }}>{m.label.split(" ")[0]}</text>
            {inside(i) && !trial && <circle cx={Math.round(C + 247 * Math.cos(rad))} cy={Math.round(C + 247 * Math.sin(rad))} r={2.5} fill="var(--earn)" />}
          </g>
        );
      })}
      <g textAnchor="middle" pointerEvents="none" aria-hidden>
        <text x={C} y={C - 46} fill="#fff" opacity={0.78} style={{ fontSize: 15, fontWeight: 500 }}>{title}</text>
        <text x={C} y={C - 9} fill="#fff" style={{ fontSize: size(money(plan ? show.planRev : show.rev)), fontWeight: 650, fontFamily: "var(--font-cormorant)", ...(rest && { fontSize: 42 }) }}>{rest ? `${share(sum.rev, sum.planRev).toFixed(1)}%` : money(plan ? show.planRev : show.rev)}</text>
        {rest && <text x={C} y={C + 21} fill="#fff" opacity={0.78} style={{ fontSize: 14.5 }}>of AOP revenue</text>}
        {rest && !span && <text x={C} y={C + 45} fill="#fff" opacity={0.78} style={{ fontSize: 14 }}>{closed} of {months.length} months completed</text>}
        {!rest && <>
        {!plan && show.planRev > 0 && <text x={C} y={C + 15} fill="#fff" opacity={0.78} style={{ fontSize: 14.5 }}>AOP {money(show.planRev)}</text>}
        <text x={C} y={C + 39} fill={plan ? "#fff" : profit < 0 ? "var(--loss-deep)" : "var(--earn)"} style={{ fontSize: 16, fontWeight: 600, fontFamily: "var(--font-cormorant)" }}>
          {plan ? "AOP, upcoming" : `EBITDA ${profit < 0 ? "loss " : ""}${money(Math.abs(profit))}`}
        </text>
        {!plan && <text x={C} y={C + 60} fill="#fff" opacity={0.78} style={{ fontSize: 14 }}>{state === "running" || state === "due" ? "Month not complete" : `${share(profit, show.rev).toFixed(1)}% margin`}</text>}
        </>}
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
