"use client";

import { useMemo, useState } from "react";
import AIInsightsCard from "@/components/ai/ai-insights-card";

/* ============================================================================
 * Behind-target strategy advisor
 * For a business owner (or leadership) — flags any vertical whose actual
 * revenue is behind its AOP target and shows an AI strategy to close the gap.
 * Reuses /api/ai/insights (page="behind-target") for the live strategy, with a
 * computed run-rate recovery plan on top.
 * ========================================================================== */

export type AdvisorVertical = { code: string; name: string; revenue: number; revAOP: number };

const L = (v: number) => `₹${(v / 1e5).toFixed(1)} L`;
const Cr = (v: number) => `₹${(v / 1e7).toFixed(2)} Cr`;
const money = (v: number) => (Math.abs(v) >= 1e7 ? Cr(v) : L(v));

// FY (Apr–Mar) months elapsed / remaining from today.
function fyMonths(): { elapsed: number; left: number } {
  const m = new Date().getMonth(); // 0=Jan
  const fyMonth = (m - 3 + 12) % 12; // Apr=0
  const elapsed = fyMonth + 1;
  return { elapsed, left: Math.max(1, 12 - elapsed) };
}

export default function BehindTargetAdvisor({
  verticals,
  period,
  scoped,
}: {
  verticals: AdvisorVertical[];
  period: string;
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
          <span className="font-serif text-[15.5px] font-bold text-navy flex-1">🎯 Behind-target strategy advisor</span>
          <span className="pill pill-green">On track</span>
        </div>
        <div className="p-5 text-[12.5px] text-ink-muted">
          {scoped ? "Your vertical is" : `All ${onTrackCount} verticals are`} at or above AOP target for {period}. No recovery plan needed — keep the run-rate and protect renewals.
        </div>
      </div>
    );
  }

  const { elapsed, left } = fyMonths();
  const currentMonthly = focus.revenue / elapsed;
  const neededMonthly = focus.gap / left; // extra per month to close the gap
  const requiredRunRate = focus.revAOP / 12; // flat monthly target
  const upliftPct = currentMonthly > 0 ? (neededMonthly / currentMonthly) * 100 : 0;

  return (
    <div className="space-y-3">
      <div className="fm-glass rounded-[16px] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[var(--border-2)] bg-gradient-to-r from-edred-50/50 to-transparent flex items-center gap-2.5 flex-wrap">
          <span className="font-serif text-[15.5px] font-bold text-navy flex-1">🎯 Behind-target strategy advisor</span>
          <span className="pill pill-red">{behind.length} behind target</span>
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
              <span className="text-[10px] font-mono font-bold text-white pl-2 truncate">Actual {money(focus.revenue)}</span>
            </div>
            <div className="absolute inset-y-0 right-2 flex items-center">
              <span className="text-[10px] font-mono font-bold text-navy">Target {money(focus.revAOP)}</span>
            </div>
          </div>

          {/* Recovery metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-4">
            <Metric label="Gap to target" value={money(focus.gap)} tone="red" sub={`${Math.round((1 - focus.ach) * 100)}% behind`} />
            <Metric label="Months left in FY" value={`${left}`} tone="navy" sub={`${elapsed} elapsed`} />
            <Metric label="Current run-rate" value={`${money(currentMonthly)}/mo`} tone="navy" sub="actual to date" />
            <Metric label="Run-rate needed" value={`${money(requiredRunRate + neededMonthly)}/mo`} tone="gold" sub={`+${upliftPct.toFixed(0)}% uplift`} />
          </div>

          <div className="mt-3 text-[12px] text-ink-muted bg-navy/[0.04] rounded-lg px-3 py-2.5 leading-relaxed">
            To hit the AOP target, {focus.name} must add <b className="text-edred">{money(focus.gap)}</b> over the remaining{" "}
            <b>{left} months</b> — about <b className="text-navy">{money(neededMonthly)}/month</b> above the flat target run-rate,
            a <b className="text-gold">{upliftPct.toFixed(0)}%</b> lift on the current pace. The AI plan below turns that into concrete moves.
          </div>
        </div>
      </div>

      {/* AI strategy to close the gap */}
      <AIInsightsCard
        page="behind-target"
        density="wide"
        title="🤖 AI strategy to hit the target"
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
          needed_extra_per_month_lakh: +(neededMonthly / 1e5).toFixed(1),
          current_run_rate_per_month_lakh: +(currentMonthly / 1e5).toFixed(1),
          note: "Business owner is BEHIND their AOP revenue target. Give a concrete, numbers-grounded recovery strategy to close the gap before year-end: pull-forward renewals, convert pipeline above the 60% conversion threshold, cross-sell top accounts, win-back lapsed clients, and protect the base. Quote the gap and the per-month uplift.",
        }}
      />
    </div>
  );
}

function Metric({ label, value, sub, tone }: { label: string; value: string; sub: string; tone: "navy" | "red" | "gold" }) {
  const c = { navy: "text-navy", red: "text-edred", gold: "text-gold" }[tone];
  return (
    <div className="rounded-xl border border-[var(--border)] p-3">
      <div className="text-[9.5px] uppercase tracking-wider font-bold text-ink-subtle">{label}</div>
      <div className={`font-mono text-[18px] font-extrabold leading-tight mt-0.5 ${c}`}>{value}</div>
      <div className="text-[10px] text-ink-subtle mt-0.5">{sub}</div>
    </div>
  );
}
