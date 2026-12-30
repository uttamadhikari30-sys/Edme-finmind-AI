"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import EmptyState from "@/components/ui/empty-state";
import Money from "@/components/ui/money";
import Range from "@/components/ui/range";
import PageHeader from "@/components/ui/page-header";
import { SCENARIOS, assumes, scenarioOf, scenarioText, underScenario, withLevers, type Figures, type ScenarioKey } from "@/lib/aop/scenarios";
import { beforeCost } from "@/lib/aop/status";
import type { PlanRow } from "@/lib/aop/summary";
import { cn } from "@/lib/utils";

const pct = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}%`;
const STATUS = { draft: { label: "Open for entry", pill: "pill-gold" }, frozen: { label: "Frozen", pill: "pill-navy" }, approved: { label: "Approved by the Board", pill: "pill-green" } };

/** The AOP for the Board, live: a scenario and two levers move every figure and chart. The
 *  scenarios and their EBITDA are those of Scenario Analysis and the Board Presentation. */
export default function AopPresentationClient({ planFy, basisFy, status, rows }: { planFy: string; basisFy: string; status: "draft" | "frozen" | "approved"; rows: PlanRow[] }) {
  const [key, setKey] = useState<ScenarioKey>("base"), [brokerage, setBrokerage] = useState(0), [cost, setCost] = useState(0);
  const chosen = scenarioOf(key), text = scenarioText(chosen, brokerage, cost);

  const { total: plan, uncosted } = useMemo(() => underScenario(rows), [rows]);
  const live = useMemo(() => underScenario(rows, withLevers(scenarioOf(key).d, brokerage, cost)), [rows, key, brokerage, cost]), now = live.total;
  const range = useMemo(() => SCENARIOS.map((s) => ({ ...s, t: underScenario(rows, s.d).total })), [rows]);
  const top = useMemo(() => live.rows.filter((r) => r.revenue > 0).sort((a, b) => b.revenue - a.revenue).slice(0, 10), [live]), widest = top[0]?.revenue || 1;
  const reset = () => { setKey("base"); setBrokerage(0); setCost(0); };

  const head = (
    <PageHeader title="Scenario Presentation" subtitle={`${planFy} Annual Operating Plan. Choose a scenario or move a lever, and every figure follows.`} right={
      <div className="flex flex-wrap items-center justify-end gap-2">
        <span className={cn("pill", STATUS[status].pill)}>{STATUS[status].label}</span>
        <button type="button" onClick={reset} disabled={!text} className="rounded-lg border border-[var(--border)] bg-card px-3 py-1.5 text-[12.5px] font-semibold text-ink-muted hover:border-navy hover:text-navy disabled:opacity-50">Reset to the plan</button>
        <Link href={`/aop-board-pack?scenario=${key}&brokUplift=${brokerage}&costAdj=${cost}`} className="rounded-lg bg-edred px-3 py-1.5 text-[12.5px] font-semibold text-white">Open as Board Presentation</Link>
      </div>
    } />
  );
  if (!rows.length) return <>{head}<Card><EmptyState title="No AOP to present yet" body={`The ${planFy} plans appear here as soon as a vertical saves its plan.`} cta={{ label: "Open Board Review", href: "/aop-board" }} /></Card></>;

  return (
    <>
      {head}
      <div className="space-y-4">
        <section aria-label="Headline figures" className="rounded-2xl p-5 text-white sm:p-6" style={{ background: "var(--hero-grad)" }}>
          <p role="status" className="mb-3 text-[13px] font-semibold text-white/75">{text ? `${text}. Not the saved AOP.` : `The ${planFy} AOP as saved`}</p>
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Hero label="Committed brokerage" value={<Money v={now.revenue} />} by={now.revenue - plan.revenue} />
            <Hero label="EBITDA" value={<Money v={now.ebitda} />} by={now.ebitda - plan.ebitda} loss={now.ebitda < 0} />
            <Hero label="EBITDA margin" value={`${now.margin.toFixed(1)}%`} points={now.margin - plan.margin} />
            <Hero label={`Growth on the ${basisFy} Latest Estimate`} value={now.growth === null ? "—" : pct(now.growth)} points={now.growth === null || plan.growth === null ? 0 : now.growth - plan.growth} />
          </dl>
          {text && <p className="mt-4 text-[12.5px] text-white/65">The plan: brokerage <Money v={plan.revenue} />, EBITDA <Money v={plan.ebitda} />, EBITDA margin {plan.margin.toFixed(1)}%.</p>}
          {uncosted > 0 && <p className="mt-3 text-[12.5px] text-white/65">EBITDA is {beforeCost(uncosted).toLowerCase()}, which Finance has not added yet.</p>}
        </section>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-5">
          <Card className="lg:col-span-2">
            <CardHeader title="Levers" />
            <CardBody>
              <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Scenario">
                {SCENARIOS.map((s) => (
                  <button key={s.key} type="button" aria-pressed={key === s.key} onClick={() => setKey(s.key)}
                    className={cn("rounded-lg border px-3 py-1.5 text-[12.5px] font-semibold transition", key === s.key ? "text-white" : "border-[var(--border)] bg-card text-ink-muted hover:border-navy hover:text-navy")}
                    style={key === s.key ? { background: s.tone, borderColor: s.tone } : undefined}>
                    {s.label}
                  </button>
                ))}
              </div>
              <Slider label="Further change in brokerage" value={brokerage} min={-20} max={30} onChange={setBrokerage} />
              <Slider label="Further change in cost" value={cost} min={-20} max={20} cost onChange={setCost} />
              <p className="mt-3 text-[12.5px] text-ink-subtle">The levers apply on top of the scenario, to every vertical.</p>
            </CardBody>
          </Card>

          <Card className="lg:col-span-3">
            <CardHeader title="Range for the Board" />
            <CardBody className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {range.map((s) => (
                <button key={s.key} type="button" aria-pressed={key === s.key} onClick={() => setKey(s.key)} className="flex flex-col rounded-xl border p-3 text-left transition hover:border-navy" style={key === s.key ? { borderColor: s.tone, boxShadow: `inset 0 0 0 1px ${s.tone}` } : { borderColor: "var(--border)" }}>
                  <span className="flex items-center gap-2 text-[13px] font-semibold text-ink"><i className="h-2.5 w-2.5 rounded-sm" style={{ background: s.tone }} />{s.label}{key === s.key && <span className="ml-auto text-[11.5px] font-normal text-ink-subtle">On view</span>}</span>
                  <Row label="Committed brokerage"><Money v={s.t.revenue} /></Row>
                  <Row label="EBITDA" strong><Money v={s.t.ebitda} /></Row>
                  <Row label="EBITDA margin">{s.t.margin.toFixed(1)}%</Row>
                  <span className="mt-1.5 block text-[11.5px] text-ink-subtle">{assumes(s.d)}</span>
                </button>
              ))}
            </CardBody>
          </Card>
        </div>

        <Card>
          <CardHeader title="From committed brokerage to EBITDA" tag={text ? { label: text, tone: "gold" } : undefined} />
          <CardBody><Waterfall t={now} /></CardBody>
        </Card>

        <Card>
          <CardHeader title="Brokerage and EBITDA by vertical" tag={text ? { label: text, tone: "gold" } : undefined} />
          <CardBody>
            <div className="space-y-3">
              {top.map((v) => (
                <div key={v.id}>
                  <div className="mb-1 flex flex-wrap items-baseline justify-between gap-x-4 text-[12.5px]">
                    <span className="font-semibold text-ink">{v.name}</span>
                    <span className="text-ink-muted">Brokerage <b className="font-mono text-ink"><Money v={v.revenue} /></b>, EBITDA <b className="font-mono text-navy"><Money v={v.ebitda} /></b></span>
                  </div>
                  <div className="flex h-4 overflow-hidden rounded-sm transition-[width] duration-500" style={{ width: `${Math.max((v.revenue / widest) * 100, 0.5)}%` }}>
                    <i className="h-full" style={{ width: `${Math.min((v.cost / v.revenue) * 100, 100)}%`, background: "var(--cost-b)" }} />
                    <i className="h-full flex-1" style={{ background: "var(--profit)" }} />
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-4 text-[12.5px] text-ink-muted">
              <span className="inline-flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{ background: "var(--cost-b)" }} />Cost</span>
              <span className="inline-flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm" style={{ background: "var(--profit)" }} />EBITDA</span>
              {live.rows.filter((r) => r.revenue > 0).length > top.length && <span>The {top.length} largest verticals by committed brokerage</span>}
            </div>
          </CardBody>
        </Card>

        <p className="text-[12.5px] text-ink-subtle">
          Committed brokerage counts renewals, and new business from the conversion threshold up. Scenarios are for discussion; the {planFy} AOP is not changed.
        </p>
      </div>
    </>
  );
}

function Hero({ label, value, by, points, loss }: { label: string; value: React.ReactNode; by?: number; points?: number; loss?: boolean }) {
  const v = by ?? points ?? 0, moved = Math.abs(v) >= (by === undefined ? 0.05 : 1);
  return (
    <div>
      <dt className="text-[12.5px] font-semibold text-white/65">{label}</dt>
      <dd className="mt-1 whitespace-nowrap font-mono text-[26px] font-bold leading-none" style={{ color: loss ? "var(--loss-deep)" : "var(--earn)" }}>{value}</dd>
      <dd className="mt-1.5 h-5 text-[12.5px]" style={{ color: v < 0 ? "var(--loss-deep)" : "var(--on-deep)" }}>{moved && <>{by === undefined ? `${v > 0 ? "+" : "−"}${Math.abs(v).toFixed(1)} points` : <Money v={by} plus />} against the plan</>}</dd>
    </div>
  );
}

function Row({ label, strong, children }: { label: string; strong?: boolean; children: React.ReactNode }) {
  return <span className="mt-1 flex items-baseline justify-between text-[12.5px] text-ink-muted">{label}<b className={cn("font-mono", strong ? "text-[14.5px] text-navy" : "font-semibold text-ink")}>{children}</b></span>;
}

function Slider({ label, value, min, max, cost, onChange }: { label: string; value: number; min: number; max: number; cost?: boolean; onChange: (v: number) => void }) {
  return (
    <label className="mb-3 block">
      <span className="mb-1 flex items-baseline justify-between">
        <span className="text-[13px] font-semibold text-ink">{label}</span>
        <span className={cn("font-mono text-[14px] font-bold", value === 0 ? "text-ink-subtle" : (cost ? value < 0 : value > 0) ? "text-edgreen" : "text-gold")}>{value > 0 ? "+" : value < 0 ? "−" : ""}{Math.abs(value)}%</span>
      </span>
      <Range label={label} min={min} max={max} value={value} onChange={onChange} />
      <span className="mt-0.5 flex justify-between text-[11.5px] text-ink-subtle"><span>−{-min}%</span><span>+{max}%</span></span>
    </label>
  );
}

function Waterfall({ t }: { t: Figures }) {
  const bars = [
    { label: "Committed brokerage", from: 0, to: t.revenue, v: t.revenue, color: "var(--navy)", sub: true },
    { label: "Own cost", from: t.cm1, to: t.revenue, v: -t.ownCost, color: "var(--cost-b)" },
    { label: "Contribution Margin 1", from: 0, to: t.cm1, v: t.cm1, color: "rgb(var(--teal-rgb))", sub: true },
    { label: "Mid office cost", from: t.cm2, to: t.cm1, v: -t.midOffice, color: "var(--cost-b)" },
    { label: "Contribution Margin 2", from: 0, to: t.cm2, v: t.cm2, color: "rgb(var(--teal-rgb))", sub: true },
    { label: "Support expenses", from: t.ebitda, to: t.cm2, v: -t.support, color: "var(--cost-b)" },
    { label: "EBITDA", from: 0, to: t.ebitda, v: t.ebitda, color: "var(--profit)", sub: true },
  ];
  // The scale starts below zero when a margin does.
  const lo = Math.min(0, t.cm1, t.cm2, t.ebitda), size = Math.max(t.revenue, 0) - lo || 1;
  return (
    <div className="space-y-2">
      {bars.map((b) => (
        <div key={b.label} className="flex items-center gap-3">
          <div className={cn("w-[38%] text-right text-[13px] sm:w-[22%]", b.sub ? "font-semibold text-ink" : "text-ink-muted")}>{b.label}</div>
          <div className="relative h-7 flex-1">
            <i className="absolute inset-y-0 rounded-sm transition-all duration-500" style={{ left: `${((Math.min(b.from, b.to) - lo) / size) * 100}%`, width: `${(Math.abs(b.to - b.from) / size) * 100}%`, background: b.color }} />
            {lo < 0 && <i className="absolute inset-y-0 w-px bg-[var(--text-3)]" style={{ left: `${(-lo / size) * 100}%` }} />}
          </div>
          <div className={cn("w-[116px] text-right font-mono text-[13px]", b.sub ? "font-bold text-navy" : "text-ink-muted")}><Money v={b.v} /></div>
        </div>
      ))}
    </div>
  );
}
