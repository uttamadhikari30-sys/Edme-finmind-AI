"use client";

import { useMemo, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import Range from "@/components/ui/range";
import Stat from "@/components/ui/stat";
import { ATTAINMENT_NOTE, ATTAINMENT_PILL, type Attainment } from "@/lib/attainment";
import { formatCurrencyLakhs } from "@/lib/currency";

export type MTTRow = {
  id: string;
  name: string;
  /** Posted to the ledger, year to date. */
  actual: number;
  expense: number;
  profit: number;
  margin: number;
  /** Revenue AOP of the full year, and what is left of it. */
  target: number;
  attain: number;
  gap: number;
  /** Revenue of the full year by the Latest Estimate, and its share of the AOP. */
  estimate: number;
  expected: number;
  /** By the Latest Estimate; null where there is no AOP to compare it with. */
  status: Attainment | null;
};

/** onTrack of count verticals that have an AOP. */
export type MTTTotals = MTTRow & { onTrack: number; count: number };

const L = (v: number | string) => <Money v={v} />;
const STATUS_HEX: Record<string, string> = { Ahead: "var(--green)", "On track": "var(--ink-text)", "At risk": "var(--gold)", Behind: "var(--red)" };
const pctW = (n: number) => `${Math.max(0, Math.min(100, n))}%`;

type View = "target" | "pnl" | "attain";

export default function MarketToTargetClient({
  rows,
  totals,
  pace,
  monthsElapsed,
  scoped,
}: {
  rows: MTTRow[];
  totals: MTTTotals;
  pace: number;
  monthsElapsed: number;
  scoped: boolean;
}) {
  const [view, setView] = useState<View>("target");

  // Chart ordering: by revenue for target/pnl, by the Latest Estimate against AOP for attain.
  const chartRows = useMemo(() => {
    const r = [...rows];
    if (view === "attain") r.sort((a, b) => b.expected - a.expected);
    else r.sort((a, b) => b.actual - a.actual);
    return r;
  }, [rows, view]);

  const maxVal = useMemo(() => Math.max(1, ...rows.map((r) => Math.max(r.actual, r.target))), [rows]);
  const maxRev = useMemo(() => Math.max(1, ...rows.map((r) => r.actual)), [rows]);

  return (
    <div className="space-y-4">
      {/* KPI strip — revenue attainment + P&L */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        <Stat label="Revenue (YTD)" value={L(totals.actual)} tone="navy" />
        <Stat label="AOP, full year" value={L(totals.target)} tone="gold" sub={totals.gap > 0 ? <>{L(totals.gap)} still to earn</> : <>exceeded by {L(-totals.gap)}</>} />
        <Stat label="Achievement" value={`${totals.attain.toFixed(0)}%`} tone={totals.attain >= pace * 100 ? "green" : "red"} sub={`${monthsElapsed} of 12 months, ${(pace * 100).toFixed(0)}% of the year`} />
        <Stat label="Verticals on track" value={`${totals.onTrack} of ${totals.count}`} tone="green" sub={totals.target > 0 ? `Latest Estimate ${totals.expected.toFixed(0)}% of AOP` : "no AOP entered"} />
        <Stat label="Cost to Serve (YTD)" value={L(totals.expense)} tone="red" />
        <Stat label="EBITDA (YTD)" value={L(totals.profit)} tone="green" sub={`${totals.margin.toFixed(0)}% margin`} />
      </div>

      {/* Growth playbook — play the market & profit. It starts from what has been earned. */}
      {totals.actual > 0 && <GrowthPlaybook totals={totals} />}

      {/* Data visualization */}
      <Card>
        <CardHeader
          title="Performance by vertical"
          tag={{ label: view === "target" ? "Actual vs Target" : view === "pnl" ? "P&L" : "Achievement", tone: "navy" }}
          right={
            <div className="inline-flex rounded-lg border border-[var(--border)] overflow-hidden text-[11px] font-semibold">
              <SegBtn active={view === "target"} onClick={() => setView("target")} label="Actual vs Target" tone="navy" />
              <SegBtn active={view === "pnl"} onClick={() => setView("pnl")} label="P&L" tone="green" />
              <SegBtn active={view === "attain"} onClick={() => setView("attain")} label="Achievement" tone="gold" />
            </div>
          }
        />
        <CardBody>
          {/* Legend */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-muted mb-3">
            {view === "target" && (<>
              <Legend color="var(--ink-text)" label="Actual (YTD)" />
              <Legend color="rgb(var(--gold-rgb) / 0.25)" label="AOP, full year" />
              <Legend color="var(--red)" label={`Pace line (${(pace * 100).toFixed(0)}%)`} line />
            </>)}
            {view === "pnl" && (<>
              <Legend color="var(--green)" label="EBITDA" />
              <Legend color="var(--red)" label="Cost to serve" />
              <span className="text-ink-subtle">bar width represents revenue</span>
            </>)}
            {view === "attain" && (<>
              <Legend color="var(--green)" label="Ahead / On track" />
              <Legend color="var(--gold)" label="At risk" />
              <Legend color="var(--red)" label="Behind" />
              <Legend color="var(--ink-text)" label={`Pace (${(pace * 100).toFixed(0)}%)`} line />
            </>)}
          </div>

          <div className="space-y-2.5">
            {chartRows.map((r) => (
              <div key={r.id} className="flex items-center gap-3">
                <div className="w-[120px] sm:w-[150px] flex-shrink-0 text-[11.5px] font-semibold text-navy truncate" title={r.name}>{r.name}</div>
                <div className="flex-1 min-w-0">
                  {view === "target" && <TargetBar r={r} maxVal={maxVal} pace={pace} />}
                  {view === "pnl" && <PnlBar r={r} maxRev={maxRev} />}
                  {view === "attain" && <AttainBar r={r} pace={pace} />}
                </div>
              </div>
            ))}
            {chartRows.length === 0 && <div className="text-center text-ink-subtle py-6 text-[12px]">No vertical data is available.</div>}
          </div>
        </CardBody>
      </Card>

      {/* Full table — revenue, P&L and pace */}
      <Card>
        <CardHeader title="Vertical scorecard: revenue, P&L and Latest Estimate" tag={{ label: `${monthsElapsed} of 12 months`, tone: "navy" }} />
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead>
                <tr>
                  <th>Vertical</th>
                  <th className="r">Revenue</th>
                  <th className="r">Cost</th>
                  <th className="r">EBITDA</th>
                  <th className="r">Margin</th>
                  <th className="r">AOP, full year</th>
                  <th className="r">Achievement</th>
                  <th className="r">Gap to AOP</th>
                  <th className="r">Latest Estimate</th>
                  <th className="r">Estimate, % of AOP</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="font-semibold">{r.name}</td>
                    <td className="r">{L(r.actual)}</td>
                    <td className="r text-ink-subtle">{L(r.expense)}</td>
                    <td className="r font-semibold text-edgreen">{L(r.profit)}</td>
                    <td className={`r font-semibold ${r.margin >= 30 ? "text-edgreen" : r.margin >= 20 ? "text-gold" : "text-edred"}`}>{r.actual > 0 ? `${r.margin.toFixed(0)}%` : "—"}</td>
                    <td className="r text-ink-subtle">{r.target > 0 ? L(r.target) : "—"}</td>
                    <td className={`r font-semibold ${r.attain >= pace * 100 ? "text-edgreen" : "text-edred"}`}>{r.target > 0 ? `${r.attain.toFixed(0)}%` : "—"}</td>
                    <td className="r">{L(r.gap)}</td>
                    <td className="r">{L(r.estimate)}</td>
                    <td className="r font-semibold">{r.target > 0 ? `${r.expected.toFixed(0)}%` : "—"}</td>
                    <td>{r.status ? <span className={`pill ${ATTAINMENT_PILL[r.status]}`}>{r.status}</span> : <span className="text-ink-muted text-[11px]">{r.target > 0 ? "—" : "No AOP"}</span>}</td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={11} className="text-center text-ink-subtle py-6">No vertical revenue or AOP is available.</td></tr>}
              </tbody>
              {rows.length > 0 && (
                <tfoot>
                  <tr className="font-bold border-t-2 border-[var(--border)]">
                    <td>Total</td>
                    <td className="r">{L(totals.actual)}</td>
                    <td className="r">{L(totals.expense)}</td>
                    <td className="r text-edgreen">{L(totals.profit)}</td>
                    <td className="r">{totals.margin.toFixed(0)}%</td>
                    <td className="r">{L(totals.target)}</td>
                    <td className="r">{totals.target > 0 ? `${totals.attain.toFixed(0)}%` : "—"}</td>
                    <td className="r">{L(totals.gap)}</td>
                    <td className="r">{L(totals.estimate)}</td>
                    <td className="r">{totals.target > 0 ? `${totals.expected.toFixed(0)}%` : "—"}</td>
                    <td>{totals.status && <span className={`pill ${ATTAINMENT_PILL[totals.status]}`}>{totals.status}</span>}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </CardBody>
      </Card>

      <p className="text-[11px] text-ink-muted">
        Revenue, cost and EBITDA are the posted months; margin is EBITDA ÷ revenue. Achievement is revenue to date ÷ full-year AOP, and the pace line marks the share of the year completed ({(pace * 100).toFixed(0)}%). The gap is AOP less revenue to date. The Latest Estimate takes the posted months at actual and the open months at the Business Head&apos;s own estimate or at the achievement to date. The status compares it with the AOP: {ATTAINMENT_NOTE}.
      </p>
    </div>
  );
}

/* ---------- growth playbook (play the market & profit) ---------- */

type Play = { key: string; name: string; u: number; e: number; blurb: string; color: string };
const PLAYS: Play[] = [
  { key: "grow", name: "Growth Acceleration", u: 10, e: 3, color: "var(--ink-text)", blurb: "Grow all verticals by 10% with selective automation and deeper client relationships." },
  { key: "margin", name: "Margin & AI Efficiency", u: 0, e: 15, color: "var(--green)", blurb: "Maintain revenue and reduce cost to serve by 15% through AI-enabled onboarding, monitoring and claims intake." },
  { key: "share", name: "Market Share Expansion", u: 22, e: 6, color: "var(--purple)", blurb: "Grow revenue by 22% through investment in distribution ahead of commission caps." },
  { key: "combo", name: "Balanced Growth", u: 14, e: 10, color: "var(--gold)", blurb: "Grow revenue by 14% and improve cost efficiency by 10%. Recommended base case." },
];

function GrowthPlaybook({ totals }: { totals: MTTTotals }) {
  const preset = PLAYS[3];
  const [key, setKey] = useState(preset.key);
  const [u, setU] = useState(preset.u); // revenue uplift %
  const [e, setE] = useState(preset.e); // cost-to-serve efficiency %

  const pick = (p: Play) => { setKey(p.key); setU(p.u); setE(p.e); };
  const active = PLAYS.find((p) => p.key === key);
  const accent = active?.color ?? "var(--ink-text)";

  const r0 = totals.actual, c0 = totals.expense, p0 = totals.profit;
  const cr = r0 > 0 ? c0 / r0 : 0.66; // blended cost ratio for marginal growth
  const addRev = r0 * (u / 100);
  const r1 = r0 + addRev;
  const c1 = (c0 + addRev * cr) * (1 - e / 100);
  const p1 = r1 - c1;
  const m1 = r1 > 0 ? (p1 / r1) * 100 : 0;
  const dProfit = p1 - p0;
  const dProfitPct = p0 !== 0 ? (dProfit / Math.abs(p0)) * 100 : 0;

  // bar scale for baseline vs play profit
  const maxP = Math.max(p0, p1, 1);

  return (
    <Card>
      <CardHeader
        title="Growth Scenarios"
        tag={{ label: active ? active.name : "Custom", tone: "navy" }}
        right={<span className="text-[11px] text-ink-subtle">select a scenario or adjust the levers</span>}
      />
      <CardBody>
        {/* Play tabs */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {PLAYS.map((p) => {
            const on = key === p.key;
            return (
              <button key={p.key} type="button" onClick={() => pick(p)} aria-pressed={on}
                className={`text-left rounded-xl border-2 p-3 transition ${on ? "" : "bg-card border-[var(--border)] hover:border-navy"}`}
                style={on ? { borderColor: p.color, background: `color-mix(in srgb, ${p.color} 12%, rgb(var(--surface-rgb)))` } : undefined}>
                <div className="text-[12px] font-bold text-navy">{p.name}</div>
                <div className="text-[11px] mt-1 font-mono font-bold text-ink-muted">Revenue +{p.u}% · Cost −{p.e}%</div>
                <p className="text-[11px] mt-1 leading-snug text-ink-muted">{p.blurb}</p>
              </button>
            );
          })}
        </div>

        {/* Levers */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
          <div>
            <div className="flex items-center justify-between text-[11px] font-semibold text-ink-muted mb-1">
              <span>Revenue uplift</span><span className="font-mono text-navy">+{u}%</span>
            </div>
            <Range label="Revenue uplift" min={0} max={30} value={u} onChange={(v) => { setU(v); setKey("custom"); }} />
            <div className="text-[11px] text-ink-subtle">adds {L(addRev)} of revenue</div>
          </div>
          <div>
            <div className="flex items-center justify-between text-[11px] font-semibold text-ink-muted mb-1">
              <span>Cost-to-serve efficiency</span><span className="font-mono text-edgreen">−{e}%</span>
            </div>
            <Range label="Cost-to-serve efficiency" min={0} max={25} value={e} onChange={(v) => { setE(v); setKey("custom"); }} />
            <div className="text-[11px] text-ink-subtle">cost reduction through AI and automation</div>
          </div>
        </div>

        {/* Output */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
          <PlayTile label="Revenue" value={L(r1)} sub={<Money v={addRev} plus />} tone="navy" />
          <PlayTile label="Cost to serve" value={L(c1)} sub={<Money v={c1 - c0} plus />} tone="red" />
          <PlayTile label="EBITDA" value={L(p1)} sub={<><Money v={dProfit} plus />, {dProfitPct >= 0 ? "+" : ""}{dProfitPct.toFixed(0)}%</>} tone="green" big />
          <PlayTile label="Margin" value={`${m1.toFixed(0)}%`} sub={`from ${(r0 > 0 ? (p0 / r0) * 100 : 0).toFixed(0)}%`} tone="gold" big />
        </div>

        {/* Baseline -> play profit bar */}
        <div className="mt-3 rounded-xl border border-navy/15 bg-navy/[0.03] p-3.5">
          <div className="flex items-center justify-between text-[11px] uppercase tracking-wider font-bold text-ink-subtle mb-2">
            <span>EBITDA to date</span><span>Under this scenario</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-[14px] font-bold text-ink w-[90px]">{L(p0)}</span>
            <div className="flex-1 h-3 rounded-full bg-[var(--border)] overflow-hidden flex">
              <div className="h-full bg-navy" style={{ width: pctW((Math.min(p0, p1) / maxP) * 100) }} />
              <div className="h-full" style={{ width: pctW((Math.abs(p1 - p0) / maxP) * 100), background: accent }} />
            </div>
            <span className="font-mono text-[16px] font-bold w-[90px] text-right" style={{ color: accent }}>{L(p1)}</span>
          </div>
          <p className="text-[11px] text-ink-muted mt-2 leading-snug">
            <b className="text-navy">{active ? active.name : "Custom scenario"}</b>: {u}% more revenue and {e}% less cost to serve would move EBITDA from <b>{L(p0)}</b> to <b style={{ color: accent }}>{L(p1)}</b> (<Money v={dProfit} plus />), a margin of <b>{m1.toFixed(0)}%</b>.
          </p>
        </div>

        <p className="text-[11px] text-ink-subtle mt-3 leading-snug">
          Planning levers on current business. New revenue is costed at the blended cost ratio ({(cr * 100).toFixed(0)}%); efficiency trims total cost-to-serve. Illustrative, not a forecast.
        </p>
      </CardBody>
    </Card>
  );
}

function PlayTile({ label, value, sub, tone, big }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone: "navy" | "green" | "red" | "gold"; big?: boolean }) {
  const color = { navy: "text-navy", green: "text-edgreen", red: "text-edred", gold: "text-gold" }[tone];
  return (
    <div className="rounded-xl border border-[var(--border)] bg-card p-3">
      <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle">{label}</div>
      <div className={`font-mono font-bold mt-0.5 ${color} ${big ? "text-[24px]" : "text-[18px]"}`}>{value}</div>
      {sub && <div className="text-[11px] text-ink-muted mt-0.5">{sub}</div>}
    </div>
  );
}

/* ---------- chart bars ---------- */

function TargetBar({ r, maxVal, pace }: { r: MTTRow; maxVal: number; pace: number }) {
  const paceLeft = (r.target * pace) / maxVal * 100;
  return (
    <div className="relative h-5 w-full">
      {/* target track */}
      <div className="absolute inset-y-0 left-0 rounded bg-gold/25" style={{ width: pctW((r.target / maxVal) * 100) }} />
      {/* actual bar */}
      <div className="absolute top-1/2 -translate-y-1/2 h-2.5 rounded bg-navy" style={{ width: pctW((r.actual / maxVal) * 100) }} />
      {/* pace marker */}
      {r.target > 0 && <div className="absolute inset-y-0 w-[2px] bg-edred" style={{ left: pctW(paceLeft) }} title={`Pace target ${(pace * 100).toFixed(0)}%`} />}
      {/* value label */}
      <div className="absolute inset-y-0 right-1 flex items-center">
        <span className="text-[11px] font-mono font-bold text-navy bg-card/70 rounded px-1">{L(r.actual)}{r.target > 0 ? `, ${r.attain.toFixed(0)}%` : ""}</span>
      </div>
    </div>
  );
}

function PnlBar({ r, maxRev }: { r: MTTRow; maxRev: number }) {
  const barW = (r.actual / maxRev) * 100;
  const costPct = r.actual > 0 ? (r.expense / r.actual) * 100 : 0;
  const profitPct = r.actual > 0 ? Math.max(0, (r.profit / r.actual) * 100) : 0;
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-5 rounded overflow-hidden flex" style={{ width: pctW(barW), minWidth: "16px" }}>
        <div className="h-full bg-edred" style={{ width: pctW(costPct) }} title={`Cost ${formatCurrencyLakhs(r.expense)}`} />
        <div className="h-full bg-edgreen" style={{ width: pctW(profitPct) }} title={`EBITDA ${formatCurrencyLakhs(r.profit)}`} />
      </div>
      <span className="text-[11px] font-mono text-ink-muted whitespace-nowrap">{L(r.actual)}, <b className="text-edgreen">{r.margin.toFixed(0)}%</b></span>
    </div>
  );
}

function AttainBar({ r, pace }: { r: MTTRow; pace: number }) {
  const SCALE = 120; // display scale 0..120%
  const hex = r.status ? STATUS_HEX[r.status] : "var(--ink-text)";
  return (
    <div className="flex items-center gap-2">
      <div className="relative h-5 flex-1 bg-bg-alt rounded overflow-hidden">
        <div className="absolute inset-y-0 left-0 rounded" style={{ width: pctW((r.attain / SCALE) * 100), background: hex }} />
        <div className="absolute inset-y-0 w-[2px] bg-navy" style={{ left: pctW((pace * 100 / SCALE) * 100) }} title={`Pace ${(pace * 100).toFixed(0)}%`} />
        <div className="absolute inset-0 flex items-center pl-2">
          <span className={r.attain >= 12 ? "text-[11px] font-bold text-white drop-shadow" : "text-[11px] font-bold text-ink"} style={r.attain > 0 && r.attain < 12 ? { marginLeft: `${(r.attain / SCALE) * 100}%` } : undefined}>{r.target > 0 ? `${r.attain.toFixed(0)}%` : "No AOP"}</span>
        </div>
      </div>
      {r.status && <span className={`pill ${ATTAINMENT_PILL[r.status]} flex-shrink-0`}>{r.status}</span>}
    </div>
  );
}

/* ---------- small helpers ---------- */

function SegBtn({ active, onClick, label, tone }: { active: boolean; onClick: () => void; label: string; tone: "navy" | "green" | "gold" }) {
  const bg = { navy: "bg-navy", green: "bg-edgreen", gold: "bg-gold" }[tone];
  return (
    <button onClick={onClick} className={`px-2.5 py-1 transition ${active ? `${bg} text-white` : "bg-card text-ink-muted hover:text-navy"}`}>{label}</button>
  );
}

function Legend({ color, label, line }: { color: string; label: string; line?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={line ? "w-[2px] h-3 rounded" : "w-3 h-3 rounded-sm"} style={{ background: color }} />
      {label}
    </span>
  );
}

