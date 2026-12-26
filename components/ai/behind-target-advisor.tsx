"use client";

import { useMemo, useState } from "react";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import Money from "@/components/ui/money";

/* ============================================================================
 * Behind-target strategy advisor
 * For a business owner (or leadership) — flags any vertical whose actual
 * revenue is behind its AOP target and shows an AI strategy to close the gap.
 * Reuses /api/ai/insights (page="behind-target") for the live strategy, with a
 * computed run-rate recovery plan on top.
 * ========================================================================== */

export type AdvisorVertical = { code: string; name: string; revenue: number; revAOP: number; fyAOP: number };

const L = (v: number | string) => <Money v={v} />;
const Cr = (v: number) => `₹${(v / 1e7).toFixed(2)} Cr`;
const money = (v: number) => (Math.abs(v) >= 1e7 ? Cr(v) : L(v));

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
  const behind = useMemo(() => {
    return verticals
      .filter((v) => v.revAOP > 0 && v.revenue / v.revAOP < 0.985)
      .map((v) => ({ ...v, gap: v.revAOP - v.revenue, ach: v.revenue / v.revAOP }))
      .sort((a, b) => b.gap - a.gap);
  }, [verticals]);

  const [focusCode, setFocusCode] = useState<string | null>(null);
  const focus = behind.find((b) => b.code === focusCode) ?? behind[0] ?? null;

  const onTrackCount = verticals.filter((v) => v.revAOP > 0 && v.revenue / v.revAOP >= 0.985).length;

  // Nothing behind → a short "on track" state (only if there are targets at all).
  if (!focus) {
    const hasTargets = verticals.some((v) => v.revAOP > 0);
    if (!hasTargets) return null;
    return (
      <div className="fm-glass rounded-[16px] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--border-2)] bg-gradient-to-r from-edgreen-50/50 to-transparent flex items-center gap-2.5">
          <span className="font-serif text-[15.5px] font-bold text-navy flex-1">Recovery Advisor</span>
          <span className="pill pill-green">On track</span>
        </div>
        <div className="p-5 text-[12.5px] text-ink-muted">
          {scoped ? "Your vertical is" : `All ${onTrackCount} verticals are`} at or above AOP target for {period}. No recovery plan is required. Maintain the run rate and protect renewals.
        </div>
      </div>
    );
  }

  const elapsed = Math.max(1, monthsElapsed), left = Math.max(1, 12 - monthsElapsed);
  const currentMonthly = focus.revenue / elapsed;
  const neededMonthly = Math.max(0, focus.fyAOP - focus.revenue) / left; // to finish the year on AOP
  const upliftPct = currentMonthly > 0 ? (neededMonthly / currentMonthly - 1) * 100 : 0;
  const extra = Math.max(0, neededMonthly - currentMonthly);

  return (
    <div className="space-y-3">
      <div className="fm-glass rounded-[16px] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--border-2)] bg-gradient-to-r from-edred-50/50 to-transparent flex items-center gap-2.5 flex-wrap">
          <span className="font-serif text-[15.5px] font-bold text-navy flex-1">Recovery Advisor</span>
          <span className="pill pill-red">{behind.length} below AOP</span>
          <span className="pill pill-green">{onTrackCount} on track</span>
        </div>

        {/* Focus selector when more than one is behind and not BH-scoped */}
        {!scoped && behind.length > 1 && (
          <div className="px-5 pt-3 flex flex-wrap gap-1.5">
            {behind.map((b) => (
              <button
                key={b.code}
                onClick={() => setFocusCode(b.code)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                  b.code === focus.code ? "bg-navy text-white border-navy" : "bg-card text-ink-muted border-[var(--border)] hover:border-navy"
                }`}
              >
                {b.code} · {Math.round(b.ach * 100)}%
              </button>
            ))}
          </div>
        )}

        <div className="p-5">
          <div className="flex items-baseline gap-2 flex-wrap mb-2">
            <span className="text-[16px] font-bold text-navy">{focus.name}</span>
            <span className="text-[11px] text-ink-subtle">{focus.code} · {period}</span>
            <span className="ml-auto text-[12px] font-bold text-edred">{Math.round(focus.ach * 100)}% of target</span>
          </div>

          {/* Actual vs target bar */}
          <div className="h-7 rounded-lg bg-bg-alt/70 relative overflow-hidden">
            <div
              className="absolute inset-y-0 left-0 bg-gradient-to-r from-edred to-[#ff6b78] flex items-center"
              style={{ width: `${Math.min(100, focus.ach * 100)}%` }}
            >
              <span className="text-[11px] font-mono font-bold text-white pl-2 truncate">Actual {money(focus.revenue)}</span>
            </div>
            <div className="absolute inset-y-0 right-2 flex items-center">
              <span className="text-[11px] font-mono font-bold text-navy">Target {money(focus.revAOP)}</span>
            </div>
          </div>

          {/* Recovery metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
            <Metric label="Shortfall to date" value={money(focus.gap)} tone="red" sub={`${Math.round((1 - focus.ach) * 100)}% behind`} />
            <Metric label="Months left in FY" value={`${left}`} tone="navy" sub={`${elapsed} elapsed`} />
            <Metric label="Current run rate" value={`${money(currentMonthly)}/mo`} tone="navy" sub="actual to date" />
            <Metric label="Required run rate" value={`${money(neededMonthly)}/mo`} tone="gold" sub={`${upliftPct >= 0 ? "+" : ""}${upliftPct.toFixed(0)}% on the current run rate`} />
          </div>

          <div className="mt-3 text-[12px] text-ink-muted bg-navy/[0.04] rounded-lg px-3 py-2.5 leading-relaxed">
            {focus.name} is <b className="text-edred">{money(focus.gap)}</b> behind its AOP for {period}. To finish the year on its AOP of{" "}
            <b className="text-navy">{money(focus.fyAOP)}</b> it needs <b className="text-navy">{money(neededMonthly)}</b> a month for the remaining <b>{left} months</b>,
            against <b>{money(currentMonthly)}</b> a month to date. The recommended actions are set out below.
          </div>
        </div>
      </div>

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
          note: "Business owner is BEHIND their AOP revenue target. Give a concrete, numbers-grounded recovery strategy to close the gap before year-end: pull-forward renewals, convert pipeline above the 60% conversion threshold, cross-sell top accounts, win-back lapsed clients, and protect the base. Quote the gap and the per-month uplift.",
        }}
      />
    </div>
  );
}

function Metric({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub: React.ReactNode; tone: "navy" | "red" | "gold" }) {
  const c = { navy: "text-navy", red: "text-edred", gold: "text-gold" }[tone];
  return (
    <div className="rounded-xl border border-[var(--border)] p-3">
      <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle">{label}</div>
      <div className={`font-mono text-[18px] font-extrabold leading-tight mt-0.5 ${c}`}>{value}</div>
      <div className="text-[11px] text-ink-subtle mt-0.5">{sub}</div>
    </div>
  );
}
