"use client";

import { useMemo, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Choice, { pickCard } from "@/components/ui/choice";
import Money from "@/components/ui/money";
import Range from "@/components/ui/range";
import Stat, { Figure, Stats } from "@/components/ui/stat";
import UnitName from "@/components/ui/unit-name";
import { ATTAINMENT_NOTE, ATTAINMENT_PILL, type Attainment } from "@/lib/attainment";
import { formatCurrencyLakhs, useCurrency } from "@/lib/currency";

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
const STATUS_HEX: Record<Attainment, string> = { Ahead: "var(--green)", "On track": "var(--actual)", "At risk": "var(--gold)", Behind: "var(--red)" };
const pctW = (n: number) => `${Math.max(0, Math.min(100, n))}%`;

type View = "target" | "pnl" | "attain";
const VIEWS: { id: View; label: string }[] = [{ id: "target", label: "Actual vs Target" }, { id: "pnl", label: "P&L" }, { id: "attain", label: "Achievement" }];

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
      <Stats>
        <Stat mark="act" label="Revenue (YTD)" value={L(totals.actual)} />
        <Stat mark="aop" label="AOP, full year" value={totals.target > 0 ? L(totals.target) : "—"} sub={totals.target <= 0 ? "no AOP entered" : totals.gap > 0 ? <>{L(totals.gap)} still to earn</> : <>exceeded by {L(-totals.gap)}</>} />
        <Stat label="Achievement" value={totals.target > 0 ? `${totals.attain.toFixed(0)}%` : "—"} tone={totals.target <= 0 ? undefined : totals.attain >= pace * 100 ? "green" : "red"} sub={`${monthsElapsed} of 12 months, ${(pace * 100).toFixed(0)}% of the year`} />
        <Stat label="Verticals on track" value={`${totals.onTrack} of ${totals.count}`} sub={totals.target > 0 ? `Latest Estimate ${totals.expected.toFixed(0)}% of AOP` : "no AOP entered"} />
        <Stat label="Cost to Serve (YTD)" value={L(totals.expense)} />
        <Stat label="EBITDA (YTD)" value={L(totals.profit)} sub={`${totals.margin.toFixed(0)}% margin`} />
      </Stats>

      {/* Growth playbook — play the market & profit. It starts from what has been earned. */}
      {totals.actual > 0 && <GrowthPlaybook totals={totals} />}

      {/* Data visualization */}
      <Card>
        <CardHeader
          title="Performance by vertical"
          right={<Choice label="View" value={view} options={VIEWS} onChange={(v) => setView(v)} />}
        />
        <CardBody>
          {/* Legend */}
          <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-ink-muted">
            {view === "target" && (<>
              <Legend color="var(--actual)" label="Actual (YTD)" />
              <Legend color="var(--aop)" label="AOP, full year" line />
              <Legend color="var(--ink-text)" label={`Pace line (${(pace * 100).toFixed(0)}%)`} line />
            </>)}
            {view === "pnl" && (<>
              <Legend color="var(--profit)" label="EBITDA" />
              <Legend color="var(--cost-b)" label="Cost to serve" />
              <span className="text-ink-subtle">bar width represents revenue</span>
            </>)}
            {view === "attain" && (<>
              {(Object.keys(STATUS_HEX) as Attainment[]).map((k) => <Legend key={k} color={STATUS_HEX[k]} label={k} />)}
              <Legend color="var(--ink-text)" label={`Pace (${(pace * 100).toFixed(0)}%)`} line />
            </>)}
          </div>

          <div className="space-y-2.5">
            {chartRows.map((r) => (
              <div key={r.id} className="flex items-center gap-3">
                <div className="w-[120px] sm:w-[250px] flex-shrink-0 text-[12.5px] font-semibold text-ink max-sm:leading-tight sm:truncate" title={r.name}><UnitName name={r.name} /></div>
                <div className="flex-1 min-w-0">
                  {view === "target" && <TargetBar r={r} maxVal={maxVal} pace={pace} />}
                  {view === "pnl" && <PnlBar r={r} maxRev={maxRev} />}
                  {view === "attain" && <AttainBar r={r} pace={pace} />}
                </div>
              </div>
            ))}
            {chartRows.length === 0 && <div className="text-center text-ink-subtle py-6 text-[12.5px]">No vertical data is available.</div>}
          </div>
        </CardBody>
      </Card>

      {/* Full table — revenue, P&L and pace */}
      <Card>
        <CardHeader title="Vertical scorecard: revenue, P&L and Latest Estimate" tag={{ label: `${monthsElapsed} of 12 months` }} />
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead>
                <tr>
                  <th>Vertical</th>
                  <th className="r act">Revenue</th>
                  <th className="r act">Cost</th>
                  <th className="r act">EBITDA</th>
                  <th className="r">Margin</th>
                  <th className="r aop">AOP, full year</th>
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
                    <td className="font-semibold"><UnitName name={r.name} /></td>
                    <td className="r">{L(r.actual)}</td>
                    <td className="r">{L(r.expense)}</td>
                    <td className={`r font-semibold ${r.profit < 0 ? "text-edred" : ""}`}>{L(r.profit)}</td>
                    <td className={`r ${r.margin < 0 ? "text-edred" : ""}`}>{r.actual > 0 ? `${r.margin.toFixed(0)}%` : "—"}</td>
                    <td className="r">{r.target > 0 ? L(r.target) : "—"}</td>
                    <td className={`r font-semibold ${r.attain >= pace * 100 ? "text-edgreen" : "text-edred"}`}>{r.target > 0 ? `${r.attain.toFixed(0)}%` : "—"}</td>
                    <td className="r">{L(r.gap)}</td>
                    <td className="r">{L(r.estimate)}</td>
                    <td className="r font-semibold">{r.target > 0 ? `${r.expected.toFixed(0)}%` : "—"}</td>
                    <td>{r.status ? <span className={`pill ${ATTAINMENT_PILL[r.status]}`}>{r.status}</span> : <span className="text-ink-muted text-[12px]">{r.target > 0 ? "—" : "No AOP"}</span>}</td>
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
                    <td className={`r ${totals.profit < 0 ? "text-edred" : ""}`}>{L(totals.profit)}</td>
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

      <p className="text-[12.5px] leading-snug text-ink-muted">
        Revenue, cost and EBITDA are the posted months; margin is EBITDA ÷ revenue. Achievement is revenue to date ÷ full-year AOP, and the pace line marks the share of the year completed ({(pace * 100).toFixed(0)}%). The gap is AOP less revenue to date. The Latest Estimate takes the posted months at actual and the open months at the Business Head&apos;s own estimate or at the achievement to date. The status compares it with the AOP: {ATTAINMENT_NOTE}.
      </p>
    </div>
  );
}

/* ---------- growth playbook (play the market & profit) ---------- */

type Play = { key: string; name: string; u: number; e: number; blurb: string };
const PLAYS: Play[] = [
  { key: "grow", name: "Growth Acceleration", u: 10, e: 3, blurb: "Grow all verticals by 10% with selective automation and deeper client relationships." },
  { key: "margin", name: "Margin & AI Efficiency", u: 0, e: 15, blurb: "Maintain revenue and reduce cost to serve by 15% through AI-enabled onboarding, monitoring and claims intake." },
  { key: "share", name: "Market Share Expansion", u: 22, e: 6, blurb: "Grow revenue by 22% through investment in distribution ahead of commission caps." },
  { key: "combo", name: "Balanced Growth", u: 14, e: 10, blurb: "Grow revenue by 14% and improve cost efficiency by 10%. Recommended base case." },
];

function GrowthPlaybook({ totals }: { totals: MTTTotals }) {
  const preset = PLAYS[3];
  const [key, setKey] = useState(preset.key);
  const [u, setU] = useState(preset.u); // revenue uplift %
  const [e, setE] = useState(preset.e); // cost-to-serve efficiency %

  const pick = (p: Play) => { setKey(p.key); setU(p.u); setE(p.e); };
  const active = PLAYS.find((p) => p.key === key);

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
        tag={{ label: active ? active.name : "Custom" }}
        right={<span className="text-[12.5px] text-ink-subtle">select a scenario or adjust the levers</span>}
      />
      <CardBody>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {PLAYS.map((p) => (
            <button key={p.key} type="button" onClick={() => pick(p)} aria-pressed={key === p.key} className={pickCard(key === p.key)}>
              <div className="text-[13.5px] font-semibold leading-snug text-ink">{p.name}</div>
              <div className="mt-1 font-mono text-[12.5px] font-semibold text-ink-muted">Revenue +{p.u}% · Cost −{p.e}%</div>
              <p className="mt-1 text-[12.5px] leading-snug text-ink-muted">{p.blurb}</p>
            </button>
          ))}
        </div>

        {/* Levers */}
        <div className="mt-5 grid grid-cols-1 gap-x-8 gap-y-4 text-[12.5px] text-ink-muted sm:grid-cols-2">
          <div>
            <div className="mb-1 flex items-baseline justify-between"><span>Revenue uplift</span><span className="font-mono font-semibold text-ink">+{u}%</span></div>
            <Range label="Revenue uplift" min={0} max={30} value={u} onChange={(v) => { setU(v); setKey("custom"); }} />
            <div className="text-[12.5px] text-ink-subtle">adds {L(addRev)} of revenue</div>
          </div>
          <div>
            <div className="mb-1 flex items-baseline justify-between"><span>Cost-to-serve efficiency</span><span className="font-mono font-semibold text-ink">−{e}%</span></div>
            <Range label="Cost-to-serve efficiency" min={0} max={25} value={e} onChange={(v) => { setE(v); setKey("custom"); }} />
            <div className="text-[12.5px] text-ink-subtle">cost reduction through AI and automation</div>
          </div>
        </div>

        {/* Output */}
        <Stats className="mt-5">
          <Stat label="Revenue" value={L(r1)} sub={<Money v={addRev} plus />} />
          <Stat label="Cost to serve" value={L(c1)} sub={<Money v={c1 - c0} plus />} />
          <Stat label="EBITDA" value={L(p1)} sub={<><Money v={dProfit} plus />, {dProfitPct >= 0 ? "+" : ""}{dProfitPct.toFixed(0)}%</>} tone={p1 < 0 ? "red" : undefined} />
          <Stat label="Margin" value={`${m1.toFixed(0)}%`} sub={`from ${(r0 > 0 ? (p0 / r0) * 100 : 0).toFixed(0)}%`} />
        </Stats>

        {/* EBITDA today and under the scenario */}
        <div className="mt-5 flex items-end gap-4">
          <Figure label="EBITDA to date" value={L(p0)} />
          <div className="mb-2 flex h-2.5 flex-1 overflow-hidden rounded-full bg-bg-alt">
            <div className="h-full" style={{ width: pctW((Math.min(p0, p1) / maxP) * 100), background: "var(--actual)" }} />
            <div className="h-full" style={{ width: pctW((Math.abs(p1 - p0) / maxP) * 100), background: "var(--actual-2)" }} />
          </div>
          <Figure className="text-right" label="Under this scenario" value={L(p1)} />
        </div>
        <p className="mt-2 text-[12.5px] leading-snug text-ink-muted">
          <b className="text-ink">{active ? active.name : "Custom scenario"}</b>: {u}% more revenue and {e}% less cost to serve would move EBITDA from <b>{L(p0)}</b> to <b className="text-ink">{L(p1)}</b> (<Money v={dProfit} plus />), a margin of <b>{m1.toFixed(0)}%</b>.
        </p>

        <p className="mt-3 text-[12.5px] leading-snug text-ink-subtle">
          Planning levers on current business. New revenue is costed at the blended cost ratio ({(cr * 100).toFixed(0)}%); efficiency trims total cost-to-serve. Illustrative, not a forecast.
        </p>
      </CardBody>
    </Card>
  );
}

/* ---------- chart bars ---------- */

function TargetBar({ r, maxVal, pace }: { r: MTTRow; maxVal: number; pace: number }) {
  const cur = useCurrency();
  return (
    <div className="flex items-center gap-3">
      <div className="relative h-5 flex-1">
        {/* the full-year AOP, with what has been earned on it */}
        <div className="absolute inset-y-1 left-0 rounded-sm bg-bg-alt" style={{ width: pctW((r.target / maxVal) * 100) }} />
        <div className="absolute inset-y-1 left-0 rounded-sm" style={{ width: pctW((r.actual / maxVal) * 100), background: "var(--actual)" }} />
        {r.target > 0 && <div className="absolute inset-y-0 w-[2px] -translate-x-full" style={{ left: pctW((r.target / maxVal) * 100), background: "var(--aop)" }} title={`AOP ${formatCurrencyLakhs(r.target, cur)}`} />}
        {r.target > 0 && <div className="absolute inset-y-0 w-[2px] bg-[var(--ink-text)]" style={{ left: pctW((r.target * pace) / maxVal * 100) }} title={`Pace target ${(pace * 100).toFixed(0)}%`} />}
      </div>
      <span className="w-[118px] flex-shrink-0 whitespace-nowrap text-right font-mono text-[12.5px] font-semibold text-ink">{L(r.actual)}{r.target > 0 ? `, ${r.attain.toFixed(0)}%` : ""}</span>
    </div>
  );
}

function PnlBar({ r, maxRev }: { r: MTTRow; maxRev: number }) {
  const cur = useCurrency();
  const barW = (r.actual / maxRev) * 100;
  const costPct = r.actual > 0 ? (r.expense / r.actual) * 100 : 0;
  const profitPct = r.actual > 0 ? Math.max(0, (r.profit / r.actual) * 100) : 0;
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-3 gap-px overflow-hidden rounded-sm" style={{ width: pctW(barW), minWidth: "16px" }}>
        <div className="h-full" style={{ width: pctW(costPct), background: "var(--cost-b)" }} title={`Cost ${formatCurrencyLakhs(r.expense, cur)}`} />
        <div className="h-full" style={{ width: pctW(profitPct), background: "var(--profit)" }} title={`EBITDA ${formatCurrencyLakhs(r.profit, cur)}`} />
      </div>
      <span className="whitespace-nowrap font-mono text-[12.5px] text-ink-muted">{L(r.actual)}, <b className="font-semibold text-ink">{r.margin.toFixed(0)}%</b></span>
    </div>
  );
}

function AttainBar({ r, pace }: { r: MTTRow; pace: number }) {
  const SCALE = 120; // display scale 0..120%
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative h-5 flex-1">
        <div className="absolute inset-x-0 inset-y-1 rounded-sm bg-bg-alt" />
        <div className="absolute inset-y-1 left-0 rounded-sm" style={{ width: pctW((r.attain / SCALE) * 100), background: r.status ? STATUS_HEX[r.status] : "var(--actual)" }} />
        <div className="absolute inset-y-0 w-[2px] bg-[var(--ink-text)]" style={{ left: pctW((pace * 100 / SCALE) * 100) }} title={`Pace ${(pace * 100).toFixed(0)}%`} />
      </div>
      <span className="w-12 flex-shrink-0 whitespace-nowrap text-right font-mono text-[12.5px] font-semibold text-ink">{r.target > 0 ? `${r.attain.toFixed(0)}%` : "No AOP"}</span>
      <span className="w-[68px] flex-shrink-0">{r.status && <span className={`pill ${ATTAINMENT_PILL[r.status]}`}>{r.status}</span>}</span>
    </div>
  );
}

/* ---------- small helpers ---------- */

function Legend({ color, label, line }: { color: string; label: string; line?: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={line ? "h-3 w-[2px]" : "h-2.5 w-2.5 rounded-sm"} style={{ background: color }} />
      {label}
    </span>
  );
}

