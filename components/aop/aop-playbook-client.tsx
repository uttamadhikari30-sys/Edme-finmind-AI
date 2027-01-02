"use client";

import { useMemo, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import EmptyState from "@/components/ui/empty-state";
import Money from "@/components/ui/money";
import Range from "@/components/ui/range";
import Stat from "@/components/ui/stat";
import { stanceFromGrowth } from "@/lib/aop/economics";
import { NO_CHANGE, SCENARIOS, assumes, scenarioOf, underScenario, type Drivers, type ScenarioKey } from "@/lib/aop/scenarios";
import { GROWTH_PROFILE, beforeCost } from "@/lib/aop/status";
import type { PlanRow } from "@/lib/aop/summary";
import { unitLabel } from "@/lib/scope";
import { cn } from "@/lib/utils";

const signed = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}%`;
const same = (a: Drivers, b: Drivers) => a.rev === b.rev && a.irdai === b.irdai && a.cost === b.cost && a.overhead === b.overhead;
const nil = (v: number) => Math.abs(v) < 1;
const better = (v: number) => (nil(v) ? "text-ink-muted" : v > 0 ? "text-edgreen" : "text-edred");
const TINT = { background: "rgb(var(--navy-3-rgb) / 0.10)" };
const CHOICES = SCENARIOS.map((s) => ({ id: s.key, label: s.label, title: assumes(s.d) }));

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
      <section aria-label="Company result" className="fm-glass overflow-hidden rounded-[10px]">
        <div className="grid grid-cols-2 gap-px border-b border-[var(--border-2)] bg-[var(--border-2)] max-lg:[&>:first-child]:col-span-2 lg:grid-cols-5">
          <Stat big label={`Company EBITDA, ${planFy}`} value={<Money v={scen.total.ebitda} />} tone={scen.total.ebitda < 0 ? "red" : undefined}
            sub={<>{scen.total.margin.toFixed(1)}% EBITDA margin{plan.uncosted > 0 && <span className="block">{beforeCost(plan.uncosted)}</span>}</>} />
          <Stat big label="Change against the plan" value={nil(change) ? "—" : <Money v={change} plus />} tone={nil(change) ? undefined : change < 0 ? "red" : "green"}
            sub={nil(change) ? "The plan as saved" : plan.total.ebitda ? `${signed((change / Math.abs(plan.total.ebitda)) * 100)} of the plan's EBITDA` : "The plan has no EBITDA to compare with"} />
          <Against label="Committed brokerage" plan={plan.total.revenue} now={scen.total.revenue} />
          <Against label="Contribution Margin 1" plan={plan.total.cm1} now={scen.total.cm1} />
          <Against label="Total cost" plan={plan.total.cost} now={scen.total.cost} cost />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 sm:px-5">
          <Choice label="Scenario" value={active?.key ?? ""} options={CHOICES} onChange={(k) => setD(scenarioOf(k as ScenarioKey).d)} />
          <p className="text-[13px] text-ink-muted">{active ? assumes(active.d) : "Your own drivers"}</p>
          {changed && <button type="button" onClick={() => setD(NO_CHANGE)} className="text-[12.5px] font-semibold text-navy underline underline-offset-2">Reset to the plan</button>}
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
        <CardHeader title="Effect on each vertical" tag={{ label: `${rows.length} ${rows.length === 1 ? "vertical" : "verticals"}` }} />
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
                    <td className="whitespace-nowrap font-semibold text-ink">{s.name}<span className="ml-1.5 text-[12px] font-normal text-ink-subtle">{s.code}</span></td>
                    <td className="r text-ink-muted"><Money v={p.revenue} /></td><td className="r font-semibold text-ink" style={TINT}><Money v={s.revenue} /></td>
                    <td className="r text-ink-muted"><Money v={p.ebitda} /></td><td className="r font-semibold text-ink" style={TINT}><Money v={s.ebitda} /></td>
                    <td className={cn("r font-semibold", better(by))}>{nil(by) ? "—" : <Money v={by} plus />}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[var(--border)] font-bold">
                <td>Company</td>
                <td className="r text-ink-muted"><Money v={plan.total.revenue} /></td><td className="r" style={TINT}><Money v={scen.total.revenue} /></td>
                <td className="r text-ink-muted"><Money v={plan.total.ebitda} /></td><td className="r" style={TINT}><Money v={scen.total.ebitda} /></td>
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
                  {rows.map((r) => <option key={r.id} value={r.id}>{unitLabel(r)}</option>)}
                </select>
              </label>
              <Choice label="Scenario of this owner" value={choice.key} options={CHOICES} onChange={(k) => setOwnerKey(k)} />
              <p className="pb-2 text-[12.5px] text-ink-muted">
                {one.growth === null ? `There is no ${basisFy} Latest Estimate to measure growth on.` : <>The plan grows <b className="font-mono text-ink">{signed(one.growth)}</b> on the {basisFy} Latest Estimate: {GROWTH_PROFILE[stanceFromGrowth(one.growth)].label.toLowerCase()}.</>}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-[var(--border)] p-4">
                <h4 className="mb-2 text-[13.5px] font-semibold text-ink">P&amp;L of {unitLabel(one)}</h4>
                <Line label="Committed brokerage" plan={own.plan.revenue} now={own.scen.revenue} />
                {own.plan.fees > 0 && <><Line label="Distribution fees" plan={own.plan.fees} now={own.scen.fees} cost /><Line label="Net Revenue after Distribution Fees" plan={own.plan.revenue - own.plan.fees} now={own.scen.revenue - own.scen.fees} strong /></>}
                <Line label="Own cost" plan={own.plan.ownCost} now={own.scen.ownCost} cost />
                <Line label="Contribution Margin 1" plan={own.plan.cm1} now={own.scen.cm1} strong />
                <Line label="Mid office and support" plan={own.plan.overhead} now={own.scen.overhead} cost />
                <div className="mt-1 border-t border-[var(--border)] pt-1"><Line label="EBITDA" plan={own.plan.ebitda} now={own.scen.ebitda} strong /></div>
              </div>
              <div className="rounded-xl border border-[var(--border)] p-4">
                <h4 className="mb-2 text-[13.5px] font-semibold text-ink">Company, with only {unitLabel(one)} on {choice.key === "base" ? "the base plan" : `the ${choice.label.toLowerCase()} scenario`}</h4>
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
      <span className="mt-0.5 flex justify-between text-[12px] text-ink-subtle"><span>−{max}%</span><span>0</span><span>+{max}%</span></span>
    </label>
  );
}

function Line({ label, plan, now, cost, strong }: { label: string; plan: number; now: number; cost?: boolean; strong?: boolean }) {
  const by = now - plan;
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <span className={cn("text-[13px]", strong ? "font-semibold text-ink" : "text-ink-muted")}>{label}</span>
      <span className="flex items-baseline gap-2 font-mono text-[13px]">
        {Math.abs(by) >= 1 && <span className={cn("text-[12.5px]", better(cost ? -by : by))}><Money v={by} plus /></span>}
        <span className={strong ? "font-semibold text-ink" : "text-ink"}><Money v={now} /></span>
      </span>
    </div>
  );
}

function Against({ label, plan, now, cost }: { label: string; plan: number; now: number; cost?: boolean }) {
  const by = now - plan;
  return <Stat big label={label} value={<Money v={now} />} sub={nil(by) ? "As planned" : <span className={cn("font-medium", better(cost ? -by : by))}><Money v={by} plus /></span>} />;
}
