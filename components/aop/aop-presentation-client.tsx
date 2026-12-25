"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import Money from "@/components/ui/money";

/* ============================================================================
 * AOP Presentation — a live board cockpit. Move any lever (scenario, brokerage
 * uplift, cost efficiency) and every number, delta and chart updates instantly
 * on screen, so the CEO and management see the impact as it happens.
 * ========================================================================== */

export type PresRow = {
  code: string;
  name: string;
  brokerage: number; // committed brokerage from the plan
  ownCost: number;
  midOffice: number;
  support: number;
  overhead: number;
  lyBrokerage: number;
  clientCount: number;
};

const Cr = (v: number) => `₹${(v / 1e7).toFixed(2)} Cr`;
const L = (v: number | string) => <Money v={v} />;
const pct = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;

const SCENARIOS: { key: "cons" | "base" | "aggr"; label: string; mult: number; tone: string }[] = [
  { key: "cons", label: "Conservative", mult: 0.92, tone: "var(--ink-text)" },
  { key: "base", label: "Base", mult: 1.0, tone: "var(--green)" },
  { key: "aggr", label: "Aggressive", mult: 1.12, tone: "var(--red)" },
];

function compute(rows: PresRow[], mult: number, brokUplift: number, costAdj: number) {
  const bf = mult * (1 + brokUplift / 100);
  const cf = 1 + costAdj / 100;
  let brokerage = 0, cost = 0, ly = 0;
  const verticals = rows.map((r) => {
    const b = r.brokerage * bf;
    const c = (r.ownCost + r.overhead) * cf;
    brokerage += b; cost += c; ly += r.lyBrokerage;
    return { code: r.code, name: r.name, brokerage: b, cost: c, profit: b - c, clientCount: r.clientCount };
  });
  const profit = brokerage - cost;
  return {
    brokerage, cost, profit,
    margin: brokerage > 0 ? (profit / brokerage) * 100 : 0,
    growth: ly > 0 ? ((brokerage - ly) / ly) * 100 : 0,
    verticals,
  };
}

export default function AopPresentationClient({
  org, planFy, basisFy, status, rows,
}: {
  org: string; planFy: string; basisFy: string; status: string; rows: PresRow[];
}) {
  const [scenario, setScenario] = useState<"cons" | "base" | "aggr">("base");
  const [brokUplift, setBrokUplift] = useState(0);
  const [costAdj, setCostAdj] = useState(0);

  const mult = SCENARIOS.find((s) => s.key === scenario)!.mult;

  // The committed plan baseline (Base, no lever moves) — everything is measured against it.
  const plan = useMemo(() => compute(rows, 1, 0, 0), [rows]);
  // The live scenario the board is looking at right now.
  const live = useMemo(() => compute(rows, mult, brokUplift, costAdj), [rows, mult, brokUplift, costAdj]);
  // The three pure scenarios for the range strip.
  const range = useMemo(() => SCENARIOS.map((s) => ({ ...s, ...compute(rows, s.mult, 0, 0) })), [rows]);

  const dirty = scenario !== "base" || brokUplift !== 0 || costAdj !== 0;
  const topVerts = useMemo(() => [...live.verticals].sort((a, b) => b.brokerage - a.brokerage).slice(0, 10), [live]);
  const maxBrok = Math.max(...topVerts.map((v) => v.brokerage), 1);

  function reset() { setScenario("base"); setBrokUplift(0); setCostAdj(0); }

  return (
    <div className="space-y-5">
      {/* ── Masthead ── */}
      <div className="flex items-center gap-3 flex-wrap">
        <div>
          <div className="text-[11px] uppercase tracking-[2px] font-bold text-ink-subtle">{org} · Board Presentation</div>
          <h1 className="text-[24px] font-serif font-extrabold text-navy leading-tight">Annual Operating Plan · {planFy}</h1>
        </div>
        <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider ${status === "approved" ? "bg-edgreen/15 text-edgreen" : status === "frozen" ? "bg-navy/10 text-navy" : "bg-gold/15 text-gold"}`}>
          {status}
        </span>
        <div className="ml-auto flex items-center gap-2">
          {dirty && (
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-edred">
              <span className="w-2 h-2 rounded-full bg-edred animate-blink" /> Live scenario — off plan
            </span>
          )}
          <button onClick={reset} disabled={!dirty}
            className="px-3 py-1.5 rounded-lg border border-[var(--border)] bg-card text-[11.5px] font-semibold text-ink-muted hover:border-navy hover:text-navy disabled:opacity-40 transition">
            Reset to plan
          </button>
          <Link
            href={`/aop-board-pack?scenario=${scenario}&brokUplift=${brokUplift}&costAdj=${costAdj}`}
            className="px-3 py-1.5 rounded-lg bg-edred text-white text-[11.5px] font-semibold hover:bg-edred-600 transition inline-flex items-center gap-1.5">
            ⬇ Export board pack
          </Link>
        </div>
      </div>

      {/* ── Hero KPI band ── */}
      <div className="rounded-2xl p-5 sm:p-6 relative overflow-hidden" style={{ background: "var(--hero-grad)" }}>
        <div className="absolute inset-0 opacity-[0.07]" style={{ backgroundImage: "radial-gradient(circle at 20% 20%, #fff 1px, transparent 1px)", backgroundSize: "22px 22px" }} />
        <div className="relative grid grid-cols-2 lg:grid-cols-4 gap-4">
          <HeroKpi label="Committed Brokerage" value={Cr(live.brokerage)} delta={live.brokerage - plan.brokerage} accent="#34d399" />
          <HeroKpi label="Operating Profit" value={Cr(live.profit)} delta={live.profit - plan.profit} accent="#60a5fa" />
          <HeroKpi label="Operating Margin" value={`${live.margin.toFixed(1)}%`} deltaPts={live.margin - plan.margin} accent="#fbbf24" />
          <HeroKpi label={`Growth vs ${basisFy}`} value={pct(live.growth)} deltaPts={live.growth - plan.growth} accent="#f472b6" />
        </div>
        <div className="relative mt-4 text-[11px] text-white/55">
          Baseline (committed plan): brokerage {Cr(plan.brokerage)} · profit {Cr(plan.profit)} · margin {plan.margin.toFixed(1)}%. Move a lever below — every figure updates live.
        </div>
      </div>

      {/* ── Lever deck + Scenario range ── */}
      <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">
        <div className="lg:col-span-2 rounded-2xl border border-[var(--border)] p-4 bg-gradient-to-br from-card to-bg-alt/40">
          <div className="text-[12.5px] font-bold text-navy mb-3">Scenario levers</div>
          <div className="inline-flex rounded-lg border border-[var(--border)] overflow-hidden text-[11.5px] font-semibold mb-4">
            {SCENARIOS.map((s) => (
              <button key={s.key} onClick={() => setScenario(s.key)}
                className={`px-3 py-1.5 transition ${scenario === s.key ? "text-white" : "bg-card text-ink-muted hover:text-navy"}`}
                style={scenario === s.key ? { background: s.tone } : undefined}>
                {s.label}
              </button>
            ))}
          </div>
          <Slider label="Brokerage uplift" value={brokUplift} min={-20} max={30} onChange={setBrokUplift} suffix="%" tone="var(--green)" />
          <Slider label="Cost efficiency" value={costAdj} min={-20} max={20} onChange={setCostAdj} suffix="%" tone="var(--red)" invertGood />
          <p className="text-[11px] text-ink-subtle mt-3 leading-snug">
            Uplift scales committed brokerage; cost efficiency scales total cost (negative = savings). Changes apply to every vertical and chart instantly.
          </p>
        </div>

        {/* Scenario range strip */}
        <div className="lg:col-span-3 rounded-2xl border border-[var(--border)] p-4">
          <div className="text-[12.5px] font-bold text-navy mb-3">The board&apos;s range — all three scenarios at a glance</div>
          <div className="grid grid-cols-3 gap-3">
            {range.map((s) => {
              const on = s.key === scenario;
              return (
                <div key={s.key} className={`rounded-xl border p-3 transition ${on ? "border-2 shadow-soft" : "border-[var(--border)]"}`}
                  style={on ? { borderColor: s.tone, background: `color-mix(in srgb, ${s.tone} 4%, transparent)` } : undefined}>
                  <div className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ background: s.tone }} />
                    <span className="text-[11px] font-bold text-ink">{s.label}</span>
                    {on && <span className="ml-auto text-[11px] font-bold uppercase tracking-wider text-ink-subtle">viewing</span>}
                  </div>
                  <div className="mt-2 font-mono text-[18px] font-extrabold text-navy tabular-nums">{Cr(s.brokerage)}</div>
                  <div className="text-[11px] text-ink-subtle">committed brokerage</div>
                  <div className="mt-1.5 flex items-baseline justify-between text-[11px]">
                    <span className="text-ink-muted">profit</span>
                    <span className="font-mono font-bold text-edgreen tabular-nums">{Cr(s.profit)}</span>
                  </div>
                  <div className="flex items-baseline justify-between text-[11px]">
                    <span className="text-ink-muted">margin</span>
                    <span className="font-mono font-bold text-gold tabular-nums">{s.margin.toFixed(1)}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Company P&L waterfall ── */}
      <div className="rounded-2xl border border-[var(--border)] p-5">
        <div className="text-[13px] font-bold text-navy mb-4">Company P&amp;L — committed brokerage · CM1 · CM2 · operating profit</div>
        <Waterfall
          brokerage={live.brokerage}
          ownCost={rows.reduce((s, r) => s + r.ownCost, 0) * (1 + costAdj / 100)}
          midOffice={rows.reduce((s, r) => s + r.midOffice, 0) * (1 + costAdj / 100)}
          support={rows.reduce((s, r) => s + r.support, 0) * (1 + costAdj / 100)}
          profit={live.profit}
        />
      </div>

      {/* ── Per-vertical live bars ── */}
      <div className="rounded-2xl border border-[var(--border)] p-5">
        <div className="flex items-center gap-2 mb-4">
          <div className="text-[13px] font-bold text-navy">Vertical contribution — live</div>
          <span className="ml-auto text-[11px] text-ink-subtle">top {topVerts.length} by committed brokerage · bars move with the levers</span>
        </div>
        <div className="space-y-2.5">
          {topVerts.map((v) => {
            const w = (v.brokerage / maxBrok) * 100;
            const costPct = v.brokerage > 0 ? (v.cost / v.brokerage) * 100 : 0;
            return (
              <div key={v.code}>
                <div className="flex items-baseline justify-between text-[11.5px] mb-1">
                  <span className="font-semibold text-ink">{v.code} · {v.name}</span>
                  <span className="text-ink-subtle">brok <b className="font-mono text-navy tabular-nums">{L(v.brokerage)}</b> · profit <b className="font-mono text-edgreen tabular-nums">{L(v.profit)}</b></span>
                </div>
                <div className="h-6 rounded-md bg-bg-alt/60 overflow-hidden transition-all duration-500 ease-out" style={{ width: `${Math.max(w, 6)}%`, minWidth: "30%" }}>
                  <div className="h-full flex">
                    <div className="h-full bg-edred/75 flex items-center transition-all duration-500" style={{ width: `${Math.min(costPct, 100)}%` }}>
                      <span className="text-[11px] text-white font-mono font-bold pl-1.5 truncate">{L(v.cost)}</span>
                    </div>
                    <div className="h-full bg-edgreen flex items-center justify-end transition-all duration-500" style={{ width: `${Math.max(100 - costPct, 0)}%` }}>
                      <span className="text-[11px] text-white font-mono font-bold pr-1.5 truncate">{L(v.profit)}</span>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex items-center gap-4 mt-3 text-[11px] text-ink-muted">
          <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-edred/75" />Cost</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-edgreen" />Operating profit</span>
        </div>
      </div>

      <p className="text-[11px] text-ink-subtle">
        Live scenario modelling on the committed {planFy} AOP. Brokerage counts renewals and new business above the conversion threshold. Illustrative — levers do not change the booked plan until it is re-entered and approved.
      </p>
    </div>
  );
}

/* ----------------------------------------------------------------- bits --- */

function HeroKpi({ label, value, delta, deltaPts, accent }: { label: string; value: string; delta?: number; deltaPts?: number; accent: string }) {
  const showDelta = (delta !== undefined && Math.abs(delta) >= 1) || (deltaPts !== undefined && Math.abs(deltaPts) >= 0.05);
  const up = (delta ?? deltaPts ?? 0) >= 0;
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wider font-bold text-white/55">{label}</div>
      <div className="font-mono text-[28px] sm:text-[34px] font-extrabold leading-none mt-1 tabular-nums whitespace-nowrap transition-colors" style={{ color: accent }}>
        {value}
      </div>
      <div className="h-5 mt-1.5">
        {showDelta && (
          <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-1.5 py-0.5 rounded ${up ? "bg-edgreen/20 text-emerald-300" : "bg-edred/20 text-red-300"}`}>
            {up ? "▲" : "▼"} {delta !== undefined ? Cr(Math.abs(delta)) : `${Math.abs(deltaPts ?? 0).toFixed(1)} pts`} vs plan
          </span>
        )}
      </div>
    </div>
  );
}

function Slider({ label, value, min, max, onChange, suffix, tone, invertGood }: {
  label: string; value: number; min: number; max: number; onChange: (v: number) => void; suffix: string; tone: string; invertGood?: boolean;
}) {
  const good = invertGood ? value <= 0 : value >= 0;
  return (
    <div className="mb-3">
      <div className="flex items-baseline justify-between mb-1">
        <span className="text-[11px] font-semibold text-ink-muted">{label}</span>
        <span className="font-mono text-[13px] font-extrabold tabular-nums" style={{ color: value === 0 ? "var(--text-3)" : good ? "var(--green)" : "var(--red)" }}>
          {value > 0 ? "+" : ""}{value}{suffix}
        </span>
      </div>
      <input type="range" min={min} max={max} step={1} value={value} onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-navy cursor-pointer" style={{ accentColor: tone }} />
      <div className="flex justify-between text-[11px] text-ink-subtle mt-0.5">
        <span>{min}{suffix}</span><span>0</span><span>+{max}{suffix}</span>
      </div>
    </div>
  );
}

function Waterfall({ brokerage, ownCost, midOffice, support, profit }: { brokerage: number; ownCost: number; midOffice: number; support: number; profit: number }) {
  const max = brokerage > 0 ? brokerage : 1;
  const cm1 = brokerage - ownCost;
  const cm2 = cm1 - midOffice;
  const bars = [
    { label: "Committed Brokerage", value: brokerage, color: "var(--ink-text)", from: 0, to: brokerage },
    { label: "less: BH / own cost", value: -ownCost, color: "var(--red)", from: cm1, to: brokerage },
    { label: "CM1 (Contribution Margin)", value: cm1, color: "#0E7490", from: 0, to: cm1, subtotal: true },
    { label: "less: Mid Office Cost", value: -midOffice, color: "var(--gold)", from: cm2, to: cm1 },
    { label: "CM2 (Contribution Margin)", value: cm2, color: "#0E7490", from: 0, to: cm2, subtotal: true },
    { label: "less: Support Expenses", value: -support, color: "var(--purple)", from: cm2 - support, to: cm2 },
    { label: "Operating Profit", value: profit, color: "var(--green)", from: 0, to: profit, subtotal: true },
  ];
  return (
    <div className="space-y-2.5">
      {bars.map((b) => (
        <div key={b.label} className={`flex items-center gap-3 ${(b as any).subtotal ? "border-t border-[var(--border-2)] pt-2" : ""}`}>
          <div className={`w-[34%] sm:w-[24%] text-[11.5px] text-right ${(b as any).subtotal ? "font-bold text-navy" : "font-semibold text-ink"}`}>{b.label}</div>
          <div className="flex-1 h-8 relative">
            <div className="absolute inset-y-0 rounded-md transition-all duration-500 ease-out flex items-center"
              style={{ left: `${(Math.max(0, Math.min(b.from, b.to)) / max) * 100}%`, width: `${(Math.abs(b.to - b.from) / max) * 100}%`, background: b.color }}>
            </div>
          </div>
          <div className="w-[76px] text-right font-mono text-[12.5px] font-bold tabular-nums" style={{ color: b.color }}>{L(Math.abs(b.value))}</div>
        </div>
      ))}
    </div>
  );
}
