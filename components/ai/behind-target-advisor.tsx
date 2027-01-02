"use client";

import { useMemo, useState } from "react";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import Money from "@/components/ui/money";
import Stat, { Stats } from "@/components/ui/stat";
import { ON_TRACK } from "@/lib/attainment";
import { unitLabel } from "@/lib/scope";

/* ============================================================================
 * Behind-target strategy advisor
 * For a business owner (or leadership) — flags any vertical that is not on
 * track (lib/attainment.ts) and shows an AI strategy to close the gap to its AOP.
 * Reuses /api/ai/insights (page="behind-target") for the live strategy, with a
 * computed run-rate recovery plan on top.
 * ========================================================================== */

export type AdvisorVertical = { code: string; name: string; revenue: number; revAOP: number; fyAOP: number };

const money = (v: number) => <Money v={v} />;

export default function BehindTargetAdvisor({
  verticals,
  period,
  monthsElapsed,
  scoped,
}: {
  verticals: AdvisorVertical[];
  period: string;
  monthsElapsed: number;
  scoped: boolean;
}) {
  const { behind, onTrackCount } = useMemo(() => {
    const planned = verticals.filter((v) => v.revAOP > 0).map((v) => ({ ...v, gap: v.revAOP - v.revenue, ach: v.revenue / v.revAOP }));
    const behind = planned.filter((v) => v.ach * 100 < ON_TRACK).sort((a, b) => b.gap - a.gap);
    return { behind, onTrackCount: planned.length - behind.length };
  }, [verticals]);

  const [focusCode, setFocusCode] = useState<string | null>(null);
  const focus = behind.find((b) => b.code === focusCode) ?? behind[0] ?? null;

  // Nothing behind → a short "on track" state (only if there are targets at all).
  if (!focus) {
    if (!onTrackCount) return null;
    return (
      <Card>
        <CardHeader title="Recovery Advisor" tag={{ label: "On track", tone: "green" }} />
        <CardBody className="text-[12.5px] leading-relaxed text-ink-muted">
          {scoped ? "Your vertical has" : onTrackCount === 1 ? "The vertical has" : `All ${onTrackCount} verticals have`} earned at least {ON_TRACK}% of the AOP for {period}. No recovery plan is required. Maintain the run rate and protect renewals.
        </CardBody>
      </Card>
    );
  }

  const elapsed = Math.max(1, monthsElapsed), left = Math.max(1, 12 - monthsElapsed);
  const currentMonthly = focus.revenue / elapsed;
  const neededMonthly = Math.max(0, focus.fyAOP - focus.revenue) / left; // to finish the year on AOP
  const upliftPct = currentMonthly > 0 ? (neededMonthly / currentMonthly - 1) * 100 : 0;
  const extra = Math.max(0, neededMonthly - currentMonthly);

  return (
    <div className="space-y-3">
      <Card>
        <CardHeader title="Recovery Advisor" right={<><span className="pill pill-red">{behind.length} below {ON_TRACK}% of AOP</span><span className="pill pill-green">{onTrackCount} on track</span></>} />
        <CardBody>
          {/* Focus selector when more than one is behind and not BH-scoped */}
          {!scoped && behind.length > 1 && (
            <div className="mb-5"><Choice label="Vertical" value={focus.code} options={behind.map((b) => ({ id: b.code, label: `${b.code} · ${Math.round(b.ach * 100)}%`, title: b.name }))} onChange={(c) => setFocusCode(c)} /></div>
          )}

          <div className="flex flex-wrap items-baseline gap-x-2">
            <h4 className="font-serif text-[17px] font-semibold text-ink">{focus.name}</h4>
            <span className="text-[12.5px] text-ink-subtle">{focus.code} · {period}</span>
            <span className="ml-auto text-[13px] font-semibold text-edred">{Math.round(focus.ach * 100)}% of AOP</span>
          </div>

          {/* Actual against AOP */}
          <div className="mt-2.5 h-2.5 overflow-hidden rounded-full bg-bg-alt"><div className="h-full" style={{ width: `${Math.min(100, focus.ach * 100)}%`, background: "var(--actual)" }} /></div>
          <div className="mt-1.5 flex justify-between gap-3 text-[12.5px] text-ink-muted">
            <span>Actual <b className="font-mono font-semibold text-ink">{money(focus.revenue)}</b></span>
            <span>AOP <b className="font-mono font-semibold text-ink">{money(focus.revAOP)}</b></span>
          </div>

          {/* Recovery metrics */}
          <Stats className="mt-5">
            <Stat label="Shortfall to date" value={money(focus.gap)} tone="red" sub={`${Math.round((1 - focus.ach) * 100)}% behind`} />
            <Stat label="Months left in FY" value={`${left}`} sub={`${elapsed} elapsed`} />
            <Stat label="Current run rate" value={money(currentMonthly)} sub="a month, actual to date" />
            <Stat label="Required run rate" value={money(neededMonthly)} sub={`a month, ${upliftPct >= 0 ? "+" : ""}${upliftPct.toFixed(0)}% on the current run rate`} />
          </Stats>

          <p className="mt-4 text-[12.5px] leading-relaxed text-ink-muted">
            {unitLabel(focus)} is <b className="text-edred">{money(focus.gap)}</b> behind its AOP for {period}. To finish the year on its AOP of{" "}
            <b className="text-ink">{money(focus.fyAOP)}</b> it needs <b className="text-ink">{money(neededMonthly)}</b> a month for the remaining <b>{left} months</b>,
            against <b>{money(currentMonthly)}</b> a month to date. The recommended actions are set out below.
          </p>
        </CardBody>
      </Card>

      {/* AI strategy to close the gap */}
      <AIInsightsCard
        page="behind-target"
        density="wide"
        title="Recommended recovery actions"
        context={{
          org: "Edme Insurance Brokers Limited",
          vertical: focus.name,
          vertical_code: focus.code,
          period,
          target_lakh: +(focus.revAOP / 1e5).toFixed(1),
          actual_lakh: +(focus.revenue / 1e5).toFixed(1),
          gap_lakh: +(focus.gap / 1e5).toFixed(1),
          achievement_pct: Math.round(focus.ach * 100),
          months_left_in_fy: left,
          full_year_target_lakh: +(focus.fyAOP / 1e5).toFixed(1),
          needed_extra_per_month_lakh: +(extra / 1e5).toFixed(1),
          current_run_rate_per_month_lakh: +(currentMonthly / 1e5).toFixed(1),
          note: "Business owner is BEHIND their AOP revenue target. Give a concrete, numbers-grounded recovery strategy to close the gap before year-end: pull-forward renewals, close the advanced proposals, cross-sell top accounts, win-back lapsed clients, and protect the base. Quote the gap and the per-month uplift.",
        }}
      />
    </div>
  );
}
