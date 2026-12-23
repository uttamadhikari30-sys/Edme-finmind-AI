"use client";

import { useMemo, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import { findings, planBridge, simulate, type Finding, type Levers } from "@/lib/sales/data-cuts-insights";
import type { DataCuts, Filters } from "@/lib/sales/data-cuts";
import { cn } from "@/lib/utils";

const KIND: Record<Finding["kind"], { label: string; cls: string; amount: string }> = {
  opportunity: { label: "Opportunity", cls: "pill-green", amount: "possible revenue" },
  risk: { label: "Risk", cls: "pill-red", amount: "revenue exposed" },
  plan: { label: "Plan check", cls: "pill-gold", amount: "plan vs actual" },
};
const ZERO: Levers = { yieldBps: 0, retentionPts: 0, productivityPct: 0, newRms: 0 };

export default function DataCutsIntelligence({ dc, heads, filters }: { dc: DataCuts; heads: number[]; filters: Filters }) {
  const currency = useCurrency();
  const C = (v: number) => formatCurrencyLakhs(v, currency);
  const S = (v: number) => `${v >= 0 ? "+" : "−"}${C(Math.abs(v))}`;
  const [l, setL] = useState<Levers>(ZERO);
  const list = findings(dc, heads, filters, C);
  const bridge = useMemo(() => planBridge(dc, heads, filters), [dc, heads, filters]);
  const sim = useMemo(() => simulate(dc, heads, filters, l), [dc, heads, filters, l]);
  const closes = sim.gap > 0 ? (sim.uplift / sim.gap) * 100 : null;

  if (!list.length && !bridge)
    return <Card><CardBody className="py-10 text-center text-[13px] text-ink-muted">There is no revenue in this selection yet, so there is nothing to analyse. Pick another level or clear a filter.</CardBody></Card>;

  return (
    <div className="grid grid-cols-1 xl:grid-cols-5 gap-4">
      <Card className="xl:col-span-3">
        <CardHeader title="What needs attention" right={<span className="text-[11px] text-ink-subtle">largest amount first</span>} />
        <ul>
          {list.map((f) => (
            <li key={f.id} className="flex items-start gap-4 px-5 py-3.5 border-b border-[var(--border)] last:border-0">
              <div className="flex-1 min-w-0">
                <span className={cn("pill", KIND[f.kind].cls)}>{KIND[f.kind].label}</span>
                <div className="mt-1.5 text-[13.5px] font-semibold text-ink">{f.title}</div>
                <div className="mt-0.5 text-[12px] text-ink-muted">{f.detail}</div>
              </div>
              {f.impact !== null && (
                <div className="text-right whitespace-nowrap">
                  <div className="font-mono text-[15px] font-bold text-ink">{f.kind === "plan" ? S(f.impact) : C(f.impact)}</div>
                  <div className="text-[10.5px] text-ink-subtle">{KIND[f.kind].amount}</div>
                </div>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <div className="xl:col-span-2 space-y-4">
        {bridge && (
          <Card>
            <CardHeader title="From actual to plan" />
            <CardBody>
              {[["FY 2026-27 actual", bridge.actual, true], ["More premium at today's yield", bridge.volume, false], ["Change in yield", bridge.yieldEffect, false], ["FY 2027-28 plan", bridge.plan, true]].map(([label, v, total]) => (
                <div key={label as string} className={cn("flex justify-between gap-3 py-1.5 text-[12.5px]", total ? "font-bold text-ink" : "text-ink-muted")}>
                  <span>{label as string}</span>
                  <span className={cn("font-mono", !total && ((v as number) >= 0 ? "text-edgreen" : "text-edred"))}>{total ? C(v as number) : S(v as number)}</span>
                </div>
              ))}
            </CardBody>
          </Card>
        )}
        <Card>
          <CardHeader title="What-if: close the gap to plan" right={<button onClick={() => setL(ZERO)} className="text-[11.5px] font-semibold text-ink-muted hover:text-ink">Reset</button>} />
          <CardBody>
            <Lever label="Yield" unit=" bps" max={100} step={5} value={l.yieldBps} effect={S(sim.parts.yield)} onChange={(v) => setL({ ...l, yieldBps: v })} />
            <Lever label="Renewal retention" unit=" pts" max={20} step={1} value={l.retentionPts} effect={S(sim.parts.retention)} onChange={(v) => setL({ ...l, retentionPts: v })} />
            <Lever label="Revenue per RM" unit="%" max={30} step={1} value={l.productivityPct} effect={S(sim.parts.productivity)} onChange={(v) => setL({ ...l, productivityPct: v })} />
            <Lever label="New RMs" unit="" max={100} step={5} value={l.newRms} effect={S(sim.parts.hiring)} onChange={(v) => setL({ ...l, newRms: v })} />
            <div className="mt-4 pt-3 border-t border-[var(--border)]" aria-live="polite">
              <div className="flex justify-between text-[13px] font-bold text-ink"><span>Revenue after changes</span><span className="font-mono">{C(sim.revenue)}</span></div>
              {closes !== null && (
                <>
                  <div className="mt-2 h-2 rounded-full bg-navy/10 overflow-hidden"><div className="h-full bg-edgreen" style={{ width: `${Math.min(100, closes)}%` }} /></div>
                  <div className="mt-1.5 text-[12px] text-ink-muted">Closes {closes.toFixed(0)}% of the {C(sim.gap)} gap to plan.</div>
                </>
              )}
              {l.newRms > 0 && <div className="mt-1 text-[12px] text-ink-muted">{l.newRms} new RMs cost {C(sim.hiringCost)} a year at average CTC. Year one assumes half the average productivity.</div>}
              <div className="mt-1 text-[11px] text-ink-subtle">Each lever is measured on its own, so combined effects are approximate.</div>
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}

function Lever({ label, unit, max, step, value, effect, onChange }: { label: string; unit: string; max: number; step: number; value: number; effect: string; onChange: (v: number) => void }) {
  return (
    <label className="block mb-3">
      <span className="flex justify-between text-[12.5px]"><span className="font-semibold text-ink">{label} <span className="font-mono text-ink-muted">+{value}{unit}</span></span><span className="font-mono text-edgreen">{effect}</span></span>
      <input type="range" min={0} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full mt-1.5 accent-[#00a878]" />
    </label>
  );
}
