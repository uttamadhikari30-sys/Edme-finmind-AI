"use client";

import { useMemo, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";

export type PlaybookRow = {
  code: string;
  name: string;
  committed: number;
  ownCost: number;
  overhead: number;
  priorBrokerage: number;
};

const L = (v: number | string) => <Money v={v} />;
const Lc = (v: number) => `₹${(v / 1e7).toFixed(2)} Cr`;
const signed = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;

type Drivers = { rev: number; irdai: number; cost: number; overhead: number };
const ZERO: Drivers = { rev: 0, irdai: 0, cost: 0, overhead: 0 };

const PRESETS: { key: string; label: string; d: Drivers; c: string }[] = [
  { key: "cons", label: "Conservative", d: { rev: -8, irdai: -2, cost: 2, overhead: 2 }, c: "var(--ink-text)" },
  { key: "base", label: "Base plan", d: ZERO, c: "var(--text-3)" },
  { key: "mod", label: "Moderate", d: { rev: 6, irdai: 0, cost: 4, overhead: 3 }, c: "var(--green)" },
  { key: "aggr", label: "Ambitious", d: { rev: 15, irdai: 1, cost: 8, overhead: 6 }, c: "var(--red)" },
];

// Growth of the committed plan vs the prior-year actual → the owner's natural stance.
function growthStance(growthPct: number): { key: string; label: string; c: string } {
  if (growthPct < 5) return { key: "cons", label: "Conservative", c: "var(--ink-text)" };
  if (growthPct <= 18) return { key: "mod", label: "Moderate", c: "var(--green)" };
  return { key: "aggr", label: "Ambitious", c: "var(--red)" };
}

function scenarioRow(r: PlaybookRow, d: Drivers) {
  const committed = r.committed * (1 + d.rev / 100) * (1 + d.irdai / 100);
  const ownCost = r.ownCost * (1 + d.cost / 100);
  const overhead = r.overhead * (1 + d.overhead / 100);
  const operating = committed - ownCost;
  const estimated = operating - overhead;
  return { committed, ownCost, overhead, operating, estimated };
}

export default function AopPlaybookClient({
  rows,
  planFy,
  basisFy,
}: {
  rows: PlaybookRow[];
  planFy: string;
  basisFy: string;
}) {
  const [d, setD] = useState<Drivers>(ZERO);
  const [focusCode, setFocusCode] = useState<string>(rows[0]?.code ?? "");
  const [focusKey, setFocusKey] = useState<string>("base");

  const base = useMemo(() => rollup(rows, ZERO), [rows]);
  const scen = useMemo(() => rollup(rows, d), [rows, d]);

  const profitDelta = scen.estimated - base.estimated;
  const profitDeltaPct = base.estimated !== 0 ? (profitDelta / Math.abs(base.estimated)) * 100 : 0;
  const marginBase = base.committed > 0 ? (base.estimated / base.committed) * 100 : 0;
  const marginScen = scen.committed > 0 ? (scen.estimated / scen.committed) * 100 : 0;

  const activePreset = PRESETS.find((p) => sameDrivers(p.d, d))?.key ?? null;
  const dirty = !sameDrivers(d, ZERO);

  // ── Owner focus: apply a stance to ONE owner, see their own + company P&L move ──
  const focusRow = rows.find((r) => r.code === focusCode) ?? null;
  const focusDrivers = PRESETS.find((p) => p.key === focusKey)?.d ?? ZERO;
  const ownerBase = focusRow ? scenarioRow(focusRow, ZERO) : null;
  const ownerScen = focusRow ? scenarioRow(focusRow, focusDrivers) : null;
  const ownerGrowth =
    focusRow && focusRow.priorBrokerage > 0
      ? ((focusRow.committed - focusRow.priorBrokerage) / focusRow.priorBrokerage) * 100
      : null;
  const ownerNatural = growthStance(ownerGrowth ?? 0);
  // Company estimated with just this owner moved to the chosen stance (others at base).
  const companyFocusEstimated =
    ownerBase && ownerScen ? base.estimated - ownerBase.estimated + ownerScen.estimated : base.estimated;
  const companyFocusDelta = companyFocusEstimated - base.estimated;
  const ownerProfitDelta = ownerBase && ownerScen ? ownerScen.estimated - ownerBase.estimated : 0;

  return (
    <div className="space-y-4">
      {/* Headline scenario profit */}
      <div className="rounded-2xl bg-gradient-to-br from-navy to-navy-800 text-white p-5 shadow-card">
        <div className="flex items-center gap-6 flex-wrap">
          <div className="min-w-[180px]">
            <div className="text-[11px] uppercase tracking-[1.5px] font-bold text-white/50 mb-1.5">
              Company Estimated Profit · {planFy}
            </div>
            <div className="font-mono text-[38px] font-bold leading-none text-gold">{Lc(scen.estimated)}</div>
            <div className="mt-2 text-[12px] text-white/70">{marginScen.toFixed(1)}% margin · {L(scen.estimated)}</div>
          </div>

          <div className="min-w-[160px]">
            <div className="text-[11px] uppercase tracking-[1.5px] font-bold text-white/50 mb-1.5">Impact against base plan</div>
            <div className={`font-mono text-[30px] font-bold leading-none ${profitDelta >= 0 ? "text-edgreen" : "text-edred"}`}>
              {profitDelta >= 0 ? "+" : ""}{Lc(profitDelta)}
            </div>
            <div className={`mt-2 text-[12px] font-semibold ${profitDelta >= 0 ? "text-edgreen" : "text-edred"}`}>
              {signed(profitDeltaPct)} against base
            </div>
          </div>

          <div className="flex-1 min-w-[220px] grid grid-cols-3 gap-3">
            <MiniKpi label="Revenue" base={base.committed} scen={scen.committed} />
            <MiniKpi label="Total Cost" base={base.ownCost + base.overhead} scen={scen.ownCost + scen.overhead} invert />
            <MiniKpi label="Operating" base={base.operating} scen={scen.operating} />
          </div>
        </div>

        {/* Preset chips */}
        <div className="flex gap-2 mt-4 flex-wrap">
          {PRESETS.map((p) => (
            <button
              key={p.key}
              onClick={() => setD(p.d)}
              className={`px-3.5 py-1.5 rounded-lg text-[12px] font-bold border-2 transition ${
                activePreset === p.key ? "border-white bg-card text-navy" : "border-white/20 text-white/70 hover:border-white/50 hover:text-white"
              }`}
            >
              {p.label}
            </button>
          ))}
          {dirty && (
            <button onClick={() => setD(ZERO)} className="px-3.5 py-1.5 rounded-lg text-[12px] font-semibold text-white/60 hover:text-white underline">
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Drivers */}
      <Card>
        <CardHeader title="Drivers" tag={{ label: "a change to any driver updates all figures", tone: "purple" }} />
        <CardBody className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5">
          <Slider label="Revenue (committed brokerage)" value={d.rev} min={-25} max={25}
            onChange={(v) => setD((s) => ({ ...s, rev: v }))} tone="var(--green)" />
          <Slider label="IRDAI consultation-paper %" value={d.irdai} min={-10} max={10} step={0.5}
            onChange={(v) => setD((s) => ({ ...s, irdai: v }))} tone="var(--purple)" />
          <Slider label="Own cost (hiring and direct)" value={d.cost} min={-25} max={25}
            onChange={(v) => setD((s) => ({ ...s, cost: v }))} tone="var(--red)" />
          <Slider label="Mid Office and Support overhead" value={d.overhead} min={-25} max={25}
            onChange={(v) => setD((s) => ({ ...s, overhead: v }))} tone="var(--orange)" />
        </CardBody>
      </Card>

      {/* Per-vertical before → after */}
      <Card>
        <CardHeader title="Vertical impact" tag={{ label: `${rows.length} verticals`, tone: "navy" }} />
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead>
                <tr>
                  <th>Vertical</th>
                  <th className="r">Committed (base)</th>
                  <th className="r" style={{ background: "var(--deep-2)", color: "#fff" }}>Committed (scenario)</th>
                  <th className="r">Estimated Profit (base)</th>
                  <th className="r" style={{ background: "var(--deep-2)", color: "#fff" }}>Estimated Profit (scenario)</th>
                  <th className="r">Δ Profit</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const b = scenarioRow(r, ZERO);
                  const s = scenarioRow(r, d);
                  const delta = s.estimated - b.estimated;
                  return (
                    <tr key={r.code}>
                      <td className="font-semibold whitespace-nowrap"><span className="pill pill-navy">{r.code}</span> {r.name}</td>
                      <td className="r font-mono text-ink-subtle">{L(b.committed)}</td>
                      <td className="r font-mono font-semibold text-navy" style={{ background: "rgb(var(--navy-rgb, 90 120 220) / 0.10)" }}>{L(s.committed)}</td>
                      <td className="r font-mono text-ink-subtle">{L(b.estimated)}</td>
                      <td className={`r font-mono font-semibold ${s.estimated >= 0 ? "text-navy" : "text-edred"}`} style={{ background: "rgb(var(--navy-rgb, 90 120 220) / 0.10)" }}>{L(s.estimated)}</td>
                      <td className={`r font-mono font-bold ${delta >= 0 ? "text-edgreen" : "text-edred"}`}>{delta >= 0 ? "+" : ""}{L(delta)}</td>
                    </tr>
                  );
                })}
                {rows.length === 0 && (
                  <tr><td colSpan={6} className="text-center text-ink-subtle py-6">No AOP data is available. Please complete the vertical plans first.</td></tr>
                )}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className="font-bold border-t-2 border-[var(--border)]">
                    <td>Company Total</td>
                    <td className="r font-mono text-ink-muted">{L(base.committed)}</td>
                    <td className="r font-mono text-navy">{L(scen.committed)}</td>
                    <td className="r font-mono text-ink-muted">{L(base.estimated)}</td>
                    <td className={`r font-mono ${scen.estimated >= 0 ? "text-navy" : "text-edred"}`}>{L(scen.estimated)}</td>
                    <td className={`r font-mono ${profitDelta >= 0 ? "text-edgreen" : "text-edred"}`}>{profitDelta >= 0 ? "+" : ""}{L(profitDelta)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </CardBody>
      </Card>

      {/* Owner focus — per-owner stance → own + company P&L */}
      {focusRow && ownerBase && ownerScen && (
        <Card>
          <CardHeader
            title="Impact by Business Owner"
            tag={{ label: "effect on own and company P&L", tone: "purple" }}
          />
          <CardBody className="space-y-4">
            <div className="flex flex-wrap items-end gap-4">
              <div>
                <label className="block text-[11px] uppercase tracking-wider font-bold text-ink-subtle mb-1">
                  Business owner
                </label>
                <select
                  value={focusCode}
                  onChange={(e) => setFocusCode(e.target.value)}
                  className="rounded-lg border-2 border-[var(--border)] bg-card px-3 py-2 text-[13px] font-semibold text-ink min-w-[220px]"
                >
                  {rows.map((r) => (
                    <option key={r.code} value={r.code}>
                      {r.code} · {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="text-[12px] text-ink-subtle">
                Plan growth vs {basisFy}:{" "}
                {ownerGrowth === null ? (
                  <span className="font-semibold text-ink">new vertical — no prior year</span>
                ) : (
                  <span className="font-mono font-bold" style={{ color: ownerNatural.c }}>
                    {signed(ownerGrowth)}
                  </span>
                )}
                {ownerGrowth !== null && (
                  <>
                    {" "}
                    · current profile{" "}
                    <span className="font-bold" style={{ color: ownerNatural.c }}>
                      {ownerNatural.label}
                    </span>
                  </>
                )}
              </div>
            </div>

            {/* Stance chips for this owner */}
            <div className="flex gap-2 flex-wrap">
              {PRESETS.map((p) => (
                <button
                  key={p.key}
                  onClick={() => setFocusKey(p.key)}
                  className={`px-3.5 py-1.5 rounded-lg text-[12px] font-bold border-2 transition ${
                    focusKey === p.key ? "text-white" : "bg-card text-ink-subtle hover:text-ink"
                  }`}
                  style={
                    focusKey === p.key
                      ? { background: p.c, borderColor: p.c }
                      : { borderColor: "var(--border)" }
                  }
                >
                  {p.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Owner's own P&L */}
              <div className="rounded-xl border-2 border-[var(--border)] p-4">
                <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle mb-3">
                  {focusRow.name}: own P&amp;L
                </div>
                <FocusLine label="Committed brokerage" base={ownerBase.committed} scen={ownerScen.committed} />
                <FocusLine label="Own cost (hiring and direct)" base={ownerBase.ownCost} scen={ownerScen.ownCost} invert />
                <FocusLine label="Mid Office and Support overhead" base={ownerBase.overhead} scen={ownerScen.overhead} invert />
                <div className="mt-2 pt-2 border-t border-[var(--border)]">
                  <FocusLine label="Estimated profit" base={ownerBase.estimated} scen={ownerScen.estimated} strong />
                </div>
                <div className={`mt-2 text-[12px] font-bold ${ownerProfitDelta >= 0 ? "text-edgreen" : "text-edred"}`}>
                  {ownerProfitDelta >= 0 ? "+" : ""}
                  {L(ownerProfitDelta)} vs this owner&apos;s base plan
                </div>
              </div>

              {/* Company P&L with only this owner moved */}
              <div className="rounded-xl border-2 border-navy/20 bg-navy/5 p-4">
                <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle mb-3">
                  Company P&amp;L with only {focusRow.name} on {PRESETS.find((p) => p.key === focusKey)?.label}
                </div>
                <FocusLine label="Company estimated profit (base)" base={base.estimated} scen={base.estimated} muted />
                <FocusLine label="Company estimated profit (scenario)" base={base.estimated} scen={companyFocusEstimated} strong />
                <div className="mt-3">
                  <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle">Impact on company</div>
                  <div className={`font-mono text-[26px] font-bold leading-none mt-1 ${companyFocusDelta >= 0 ? "text-edgreen" : "text-edred"}`}>
                    {companyFocusDelta >= 0 ? "+" : ""}
                    {Lc(companyFocusDelta)}
                  </div>
                  <div className="text-[11px] text-ink-subtle mt-1">
                    {base.estimated !== 0 ? signed((companyFocusDelta / Math.abs(base.estimated)) * 100) : "+0.0%"} of
                    company profit · {L(companyFocusDelta)}
                  </div>
                </div>
              </div>
            </div>
            <p className="text-[11px] text-ink-muted">
              Moves <span className="font-semibold text-ink">{focusRow.name}</span> to the selected profile while all other owners remain on the base plan, showing the effect of one owner on the company P&amp;L.
              The company-wide sliders above are independent of this focus.
            </p>
          </CardBody>
        </Card>
      )}

      <p className="text-[11px] text-ink-muted">
        Scenario analysis for the AOP review. A change to any driver recalculates every vertical and the company profit.
        Base plan = the saved AOP ({planFy}); margins are on committed brokerage. Scenarios are not saved; this view is for discussion by Finance and the CFO.
      </p>
    </div>
  );
}

function rollup(rows: PlaybookRow[], d: Drivers) {
  return rows.reduce(
    (t, r) => {
      const s = scenarioRow(r, d);
      return {
        committed: t.committed + s.committed,
        ownCost: t.ownCost + s.ownCost,
        overhead: t.overhead + s.overhead,
        operating: t.operating + s.operating,
        estimated: t.estimated + s.estimated,
      };
    },
    { committed: 0, ownCost: 0, overhead: 0, operating: 0, estimated: 0 }
  );
}

function sameDrivers(a: Drivers, b: Drivers) {
  return a.rev === b.rev && a.irdai === b.irdai && a.cost === b.cost && a.overhead === b.overhead;
}

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  onChange,
  tone,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  tone: string;
}) {
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <span className="text-[12px] font-semibold text-ink">{label}</span>
        <span className="font-mono text-[14px] font-bold" style={{ color: value === 0 ? "var(--text-3)" : tone }}>{signed(value)}</span>
      </div>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-navy"
        style={{ accentColor: tone }}
      />
      <div className="flex justify-between text-[11px] text-ink-subtle mt-0.5">
        <span>{min}%</span>
        <span>0</span>
        <span>+{max}%</span>
      </div>
    </div>
  );
}

function FocusLine({
  label,
  base,
  scen,
  invert,
  strong,
  muted,
}: {
  label: string;
  base: number;
  scen: number;
  invert?: boolean;
  strong?: boolean;
  muted?: boolean;
}) {
  const delta = scen - base;
  const favorable = invert ? delta <= 0 : delta >= 0;
  return (
    <div className="flex items-center justify-between py-1">
      <span className={`text-[12px] ${strong ? "font-bold text-ink" : "text-ink-subtle"}`}>{label}</span>
      <span className="flex items-center gap-2">
        <span className={`font-mono text-[13px] ${strong ? "font-bold text-navy" : muted ? "text-ink-muted" : "text-ink"}`}>
          {L(scen)}
        </span>
        {delta !== 0 && !muted && (
          <span className={`font-mono text-[11px] font-semibold ${favorable ? "text-edgreen" : "text-edred"}`}>
            ({delta >= 0 ? "+" : ""}
            {L(delta)})
          </span>
        )}
      </span>
    </div>
  );
}

function MiniKpi({ label, base, scen, invert }: { label: string; base: number; scen: number; invert?: boolean }) {
  const delta = scen - base;
  const favorable = invert ? delta <= 0 : delta >= 0;
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wider font-bold text-white/40">{label}</div>
      <div className="font-mono text-[16px] font-bold text-white mt-0.5">{Lc(scen)}</div>
      <div className={`text-[11px] font-semibold ${delta === 0 ? "text-white/40" : favorable ? "text-edgreen" : "text-edred"}`}>
        {delta >= 0 ? "+" : ""}{(delta / 1e7).toFixed(2)} Cr
      </div>
    </div>
  );
}
