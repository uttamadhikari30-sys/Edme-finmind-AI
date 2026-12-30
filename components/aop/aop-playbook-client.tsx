"use client";

import { useMemo, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import EmptyState from "@/components/ui/empty-state";
import Money from "@/components/ui/money";
import Range from "@/components/ui/range";
import { stanceFromGrowth } from "@/lib/aop/economics";
import { NO_CHANGE, SCENARIOS, assumes, scenarioOf, underScenario, type Drivers, type ScenarioKey } from "@/lib/aop/scenarios";
import { GROWTH_PROFILE, beforeCost } from "@/lib/aop/status";
import type { PlanRow } from "@/lib/aop/summary";
import { cn } from "@/lib/utils";

const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}%`;
const same = (a: Drivers, b: Drivers) => a.rev === b.rev && a.irdai === b.irdai && a.cost === b.cost && a.overhead === b.overhead;
const nil = (v: number) => Math.abs(v) < 1;
const better = (v: number) => (nil(v) ? "text-ink-muted" : v > 0 ? "text-edgreen" : "text-gold");
const TINT = { background: "rgb(var(--navy-3-rgb) / 0.10)" };

/** What each driver does to the AOP. Nothing is saved; the scenarios are those of the presentations. */
export default function AopPlaybookClient({ rows, planFy, basisFy }: { rows: PlanRow[]; planFy: string; basisFy: string }) {
  const [d, setD] = useState<Drivers>(NO_CHANGE);
  const [owner, setOwner] = useState(rows[0]?.id ?? ""), [ownerKey, setOwnerKey] = useState<ScenarioKey>("mod");

  const plan = useMemo(() => underScenario(rows), [rows]), scen = useMemo(() => underScenario(rows, d), [rows, d]);
  const change = scen.total.ebitda - plan.total.ebitda, active = SCENARIOS.find((s) => same(s.d, d)), changed = !same(d, NO_CHANGE);

  // One owner on a scenario, everyone else on the plan.
  const one = rows.find((r) => r.id === owner) ?? rows[0], choice = scenarioOf(ownerKey);
  const own = one && { plan: underScenario([one]).total, scen: underScenario([one], choice.d).total };
  const ownChange = own ? own.scen.ebitda - own.plan.ebitda : 0;

  if (!rows.length) return <Card><EmptyState title="No AOP to analyse yet" body={`Scenarios start from the saved ${planFy} plans. They appear here as soon as a vertical saves its plan.`} cta={{ label: "Open Board Review", href: "/aop-board" }} /></Card>;

  return (
    <div className="space-y-4">
      <section aria-label="Company result" className="rounded-2xl p-5 text-white shadow-card" style={{ background: "var(--hero-grad)" }}>
        <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
          <div className="min-w-[180px]">
            <p className="text-[12.5px] font-semibold text-white/70">Company EBITDA, {planFy}</p>
            <p className="mt-1 font-mono text-[34px] font-bold leading-none" style={{ color: scen.total.ebitda < 0 ? "var(--loss-deep)" : "var(--earn)" }}><Money v={scen.total.ebitda} /></p>
            <p className="mt-2 text-[12.5px] text-white/70">{scen.total.margin.toFixed(1)}% EBITDA margin</p>
            {plan.uncosted > 0 && <p className="mt-0.5 max-w-[24ch] text-[12px] text-white/70">{beforeCost(plan.uncosted)}</p>}
          </div>
          <div className="min-w-[160px]">
            <p className="text-[12.5px] font-semibold text-white/70">Change against the plan</p>
            <p className="mt-1 font-mono text-[26px] font-bold leading-none" style={{ color: nil(change) ? "var(--on-deep)" : change < 0 ? "var(--loss-deep)" : "var(--earn)" }}>{nil(change) ? "—" : <Money v={change} plus />}</p>
            <p className="mt-2 text-[12.5px] text-white/70">{nil(change) ? "The plan as saved" : plan.total.ebitda ? `${signed((change / Math.abs(plan.total.ebitda)) * 100)} of the plan's EBITDA` : "The plan has no EBITDA to compare with"}</p>
          </div>
          <dl className="grid min-w-[220px] flex-1 grid-cols-1 gap-3 sm:grid-cols-3">
            <Mini label="Committed brokerage" plan={plan.total.revenue} now={scen.total.revenue} />
            <Mini label="Contribution Margin 1" plan={plan.total.cm1} now={scen.total.cm1} />
            <Mini label="Total cost" plan={plan.total.cost} now={scen.total.cost} cost />
          </dl>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="Scenario">
          {SCENARIOS.map((s) => (
            <button key={s.key} type="button" aria-pressed={active?.key === s.key} title={assumes(s.d)} onClick={() => setD(s.d)}
              className={cn("rounded-lg border px-3.5 py-1.5 text-[12.5px] font-semibold transition", active?.key === s.key ? "border-white bg-white text-[color:var(--deep-3)]" : "border-white/25 text-white/80 hover:border-white/60 hover:text-white")}>
              {s.label}
            </button>
          ))}
          {changed && <button type="button" onClick={() => setD(NO_CHANGE)} className="px-2 py-1.5 text-[12.5px] font-semibold text-white/70 underline underline-offset-2 hover:text-white">Reset to the plan</button>}
          <p className="text-[12.5px] text-white/70">{active ? assumes(active.d) : "Your own drivers"}</p>
        </div>
      </section>

      <Card>
        <CardHeader title="Drivers" />
        <CardBody className="grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-2">
          <Slider label="Committed brokerage" value={d.rev} max={25} onChange={(v) => setD((s) => ({ ...s, rev: v }))} />
          <Slider label="Consultation paper effect on brokerage" value={d.irdai} max={10} step={0.5} onChange={(v) => setD((s) => ({ ...s, irdai: v }))} />
          <Slider label="Own cost, hiring and direct" value={d.cost} max={25} cost onChange={(v) => setD((s) => ({ ...s, cost: v }))} />
          <Slider label="Mid office and support cost" value={d.overhead} max={25} cost onChange={(v) => setD((s) => ({ ...s, overhead: v }))} />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Effect on each vertical" tag={{ label: `${rows.length} ${rows.length === 1 ? "vertical" : "verticals"}`, tone: "navy" }} />
        <CardBody className="overflow-x-auto p-0">
          <table className="fm-table" style={{ minWidth: 820 }}>
            <thead>
              <tr>
                <th>Vertical</th>
                <th className="r">Brokerage, plan</th><th className="r" style={TINT}>Brokerage, scenario</th>
                <th className="r">EBITDA, plan</th><th className="r" style={TINT}>EBITDA, scenario</th>
                <th className="r">Change in EBITDA</th>
              </tr>
            </thead>
            <tbody>
              {scen.rows.map((s, i) => {
                const p = plan.rows[i], by = s.ebitda - p.ebitda;
                return (
                  <tr key={s.id}>
                    <td className="whitespace-nowrap font-semibold text-ink">{s.name}<span className="ml-1.5 text-[11.5px] font-normal text-ink-subtle">{s.code}</span></td>
                    <td className="r text-ink-muted"><Money v={p.revenue} /></td><td className="r font-semibold text-navy" style={TINT}><Money v={s.revenue} /></td>
                    <td className="r text-ink-muted"><Money v={p.ebitda} /></td><td className="r font-semibold text-navy" style={TINT}><Money v={s.ebitda} /></td>
                    <td className={cn("r font-semibold", better(by))}>{nil(by) ? "—" : <Money v={by} plus />}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[var(--border)] font-bold">
                <td>Company</td>
                <td className="r text-ink-muted"><Money v={plan.total.revenue} /></td><td className="r text-navy" style={TINT}><Money v={scen.total.revenue} /></td>
                <td className="r text-ink-muted"><Money v={plan.total.ebitda} /></td><td className="r text-navy" style={TINT}><Money v={scen.total.ebitda} /></td>
                <td className={cn("r", better(change))}>{nil(change) ? "—" : <Money v={change} plus />}</td>
              </tr>
            </tfoot>
          </table>
        </CardBody>
      </Card>

      {one && own && (
        <Card>
          <CardHeader title="Effect of one Business Owner" />
          <CardBody className="space-y-4">
            <div className="flex flex-wrap items-end gap-4">
              <label className="text-[12.5px] font-semibold text-ink-muted">Business Owner
                <select value={one.id} onChange={(e) => setOwner(e.target.value)} className="mt-1 block min-w-[220px] rounded-lg border border-[var(--border)] bg-card px-3 py-2 text-[13px] font-semibold text-ink">
                  {rows.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </label>
              <div className="flex flex-wrap gap-2" role="group" aria-label="Scenario of this owner">
                {SCENARIOS.map((s) => (
                  <button key={s.key} type="button" aria-pressed={choice.key === s.key} title={assumes(s.d)} onClick={() => setOwnerKey(s.key)}
                    className={cn("rounded-lg border px-3.5 py-2 text-[12.5px] font-semibold transition", choice.key === s.key ? "text-white" : "border-[var(--border)] bg-card text-ink-muted hover:border-navy hover:text-navy")}
                    style={choice.key === s.key ? { background: s.tone, borderColor: s.tone } : undefined}>
                    {s.label}
                  </button>
                ))}
              </div>
              <p className="pb-2 text-[12.5px] text-ink-muted">
                {one.growth === null ? `There is no ${basisFy} Latest Estimate to measure growth on.` : <>The plan grows <b className="font-mono text-ink">{signed(one.growth)}</b> on the {basisFy} Latest Estimate: {GROWTH_PROFILE[stanceFromGrowth(one.growth)].label.toLowerCase()}.</>}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-[var(--border)] p-4">
                <h4 className="mb-2 text-[13.5px] font-semibold text-ink">P&amp;L of {one.name}</h4>
                <Line label="Committed brokerage" plan={own.plan.revenue} now={own.scen.revenue} />
                <Line label="Own cost" plan={own.plan.ownCost} now={own.scen.ownCost} cost />
                <Line label="Contribution Margin 1" plan={own.plan.cm1} now={own.scen.cm1} strong />
                <Line label="Mid office and support" plan={own.plan.overhead} now={own.scen.overhead} cost />
                <div className="mt-1 border-t border-[var(--border)] pt-1"><Line label="EBITDA" plan={own.plan.ebitda} now={own.scen.ebitda} strong /></div>
              </div>
              <div className="rounded-xl border border-[var(--border)] p-4">
                <h4 className="mb-2 text-[13.5px] font-semibold text-ink">Company, with only {one.name} on {choice.key === "base" ? "the base plan" : `the ${choice.label.toLowerCase()} scenario`}</h4>
                <Line label="EBITDA, plan" plan={plan.total.ebitda} now={plan.total.ebitda} />
                <Line label="EBITDA, scenario" plan={plan.total.ebitda} now={plan.total.ebitda + ownChange} strong />
                <p className="mt-3 text-[12.5px] text-ink-muted">
                  {Math.abs(ownChange) < 1 ? "The company EBITDA does not change." : plan.total.ebitda ? `${signed((ownChange / Math.abs(plan.total.ebitda)) * 100)} of the company's EBITDA. Every other owner stays on the plan.` : "Every other owner stays on the plan."}
                </p>
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      <p className="text-[12.5px] text-ink-subtle">
        The base plan is the saved {planFy} AOP, as on Board Review. Scenarios are for discussion and are not saved. The same four scenarios are used in the Scenario Presentation and the Board Presentation.
      </p>
    </div>
  );
}

function Slider({ label, value, max, step = 1, cost, onChange }: { label: string; value: number; max: number; step?: number; cost?: boolean; onChange: (v: number) => void }) {
  return (
    <label className="block">
      <span className="mb-1.5 flex items-center justify-between">
        <span className="text-[13px] font-semibold text-ink">{label}</span>
        <span className={cn("font-mono text-[14px] font-bold", value === 0 ? "text-ink-subtle" : better(cost ? -value : value))}>{signed(value)}</span>
      </span>
      <Range label={label} min={-max} max={max} step={step} value={value} onChange={onChange} />
      <span className="mt-0.5 flex justify-between text-[11.5px] text-ink-subtle"><span>−{max}%</span><span>0</span><span>+{max}%</span></span>
    </label>
  );
}

function Line({ label, plan, now, cost, strong }: { label: string; plan: number; now: number; cost?: boolean; strong?: boolean }) {
  const by = now - plan;
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <span className={cn("text-[13px]", strong ? "font-semibold text-ink" : "text-ink-muted")}>{label}</span>
      <span className="flex items-baseline gap-2 font-mono text-[13px]">
        {Math.abs(by) >= 1 && <span className={cn("text-[12px]", better(cost ? -by : by))}><Money v={by} plus /></span>}
        <span className={strong ? "font-bold text-navy" : "text-ink"}><Money v={now} /></span>
      </span>
    </div>
  );
}

function Mini({ label, plan, now, cost }: { label: string; plan: number; now: number; cost?: boolean }) {
  const by = now - plan;
  return (
    <div>
      <dt className="text-[12.5px] font-semibold text-white/70">{label}</dt>
      <dd className="mt-0.5 font-mono text-[16px] font-bold text-white"><Money v={now} /></dd>
      <dd className="font-mono text-[12px]" style={{ color: Math.abs(by) < 1 ? "rgb(255 255 255 / .6)" : (cost ? by > 0 : by < 0) ? "var(--loss-deep)" : "var(--on-deep)" }}>{Math.abs(by) < 1 ? "As planned" : <Money v={by} plus />}</dd>
    </div>
  );
}
