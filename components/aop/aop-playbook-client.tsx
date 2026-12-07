"use client";

import { useMemo, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";

export type PlaybookRow = {
  code: string;
  name: string;
  committed: number;
  ownCost: number;
  overhead: number;
};

const L = (v: number) => `₹${(v / 1e5).toFixed(2)} L`;
const Lc = (v: number) => `₹${(v / 1e7).toFixed(2)} Cr`;
const signed = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;

type Drivers = { rev: number; irdai: number; cost: number; overhead: number };
const ZERO: Drivers = { rev: 0, irdai: 0, cost: 0, overhead: 0 };

const PRESETS: { key: string; label: string; d: Drivers; c: string }[] = [
  { key: "cons", label: "Conservative", d: { rev: -8, irdai: -2, cost: 2, overhead: 2 }, c: "#1C3687" },
  { key: "base", label: "Base plan", d: ZERO, c: "#64748b" },
  { key: "mod", label: "Moderate", d: { rev: 6, irdai: 0, cost: 4, overhead: 3 }, c: "#00875a" },
  { key: "aggr", label: "Aggressive", d: { rev: 15, irdai: 1, cost: 8, overhead: 6 }, c: "#ED1B2F" },
];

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

  const base = useMemo(() => rollup(rows, ZERO), [rows]);
  const scen = useMemo(() => rollup(rows, d), [rows, d]);

  const profitDelta = scen.estimated - base.estimated;
  const profitDeltaPct = base.estimated !== 0 ? (profitDelta / Math.abs(base.estimated)) * 100 : 0;
  const marginBase = base.committed > 0 ? (base.estimated / base.committed) * 100 : 0;
  const marginScen = scen.committed > 0 ? (scen.estimated / scen.committed) * 100 : 0;

  const activePreset = PRESETS.find((p) => sameDrivers(p.d, d))?.key ?? null;
  const dirty = !sameDrivers(d, ZERO);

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
            <div className="text-[11px] uppercase tracking-[1.5px] font-bold text-white/50 mb-1.5">Impact vs base plan</div>
            <div className={`font-mono text-[30px] font-bold leading-none ${profitDelta >= 0 ? "text-edgreen" : "text-edred"}`}>
              {profitDelta >= 0 ? "+" : ""}{Lc(profitDelta)}
            </div>
            <div className={`mt-2 text-[12px] font-semibold ${profitDelta >= 0 ? "text-edgreen" : "text-edred"}`}>
              {signed(profitDeltaPct)} vs base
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
                activePreset === p.key ? "border-white bg-white text-navy" : "border-white/20 text-white/70 hover:border-white/50 hover:text-white"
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
        <CardHeader title="Drivers" tag={{ label: "change one — see it everywhere", tone: "purple" }} />
        <CardBody className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5">
          <Slider label="Revenue (committed brokerage)" value={d.rev} min={-25} max={25}
            onChange={(v) => setD((s) => ({ ...s, rev: v }))} tone="#00875a" />
          <Slider label="IRDAI consultation-paper %" value={d.irdai} min={-10} max={10} step={0.5}
            onChange={(v) => setD((s) => ({ ...s, irdai: v }))} tone="#7c3aed" />
          <Slider label="BH cost (hiring + direct)" value={d.cost} min={-25} max={25}
            onChange={(v) => setD((s) => ({ ...s, cost: v }))} tone="#ED1B2F" />
          <Slider label="Mid & support overhead" value={d.overhead} min={-25} max={25}
            onChange={(v) => setD((s) => ({ ...s, overhead: v }))} tone="#e07b1a" />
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
                  <th className="r" style={{ background: "#0c1e50", color: "#fff" }}>Committed (scenario)</th>
                  <th className="r">Est. Profit (base)</th>
                  <th className="r" style={{ background: "#0c1e50", color: "#fff" }}>Est. Profit (scenario)</th>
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
                      <td className="r font-mono font-semibold text-navy" style={{ background: "rgba(255,243,205,0.4)" }}>{L(s.committed)}</td>
                      <td className="r font-mono text-ink-subtle">{L(b.estimated)}</td>
                      <td className={`r font-mono font-semibold ${s.estimated >= 0 ? "text-navy" : "text-edred"}`} style={{ background: "rgba(255,243,205,0.4)" }}>{L(s.estimated)}</td>
                      <td className={`r font-mono font-bold ${delta >= 0 ? "text-edgreen" : "text-edred"}`}>{delta >= 0 ? "+" : ""}{L(delta)}</td>
                    </tr>
                  );
                })}
                {rows.length === 0 && (
                  <tr><td colSpan={6} className="text-center text-ink-subtle py-6">No AOP data yet — build vertical plans first.</td></tr>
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

      <p className="text-[11px] text-ink-muted">
        Live what-if for the AOP review meeting — move any driver and every vertical and the company profit re-compute instantly.
        Base plan = the saved AOP ({planFy}); margins are on committed brokerage. Nothing here is saved; it's a presentation tool for Finance &amp; CFO.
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
        <span className="font-mono text-[14px] font-bold" style={{ color: value === 0 ? "#64748b" : tone }}>{signed(value)}</span>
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
      <div className="flex justify-between text-[9.5px] text-ink-subtle mt-0.5">
        <span>{min}%</span>
        <span>0</span>
        <span>+{max}%</span>
      </div>
    </div>
  );
}

function MiniKpi({ label, base, scen, invert }: { label: string; base: number; scen: number; invert?: boolean }) {
  const delta = scen - base;
  const favorable = invert ? delta <= 0 : delta >= 0;
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider font-bold text-white/40">{label}</div>
      <div className="font-mono text-[16px] font-bold text-white mt-0.5">{Lc(scen)}</div>
      <div className={`text-[10.5px] font-semibold ${delta === 0 ? "text-white/40" : favorable ? "text-edgreen" : "text-edred"}`}>
        {delta >= 0 ? "+" : ""}{(delta / 1e7).toFixed(2)} Cr
      </div>
    </div>
  );
}
