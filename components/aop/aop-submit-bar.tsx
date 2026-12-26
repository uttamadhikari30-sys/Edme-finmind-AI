"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Money from "@/components/ui/money";
import { stanceFromGrowth } from "@/lib/aop/economics";
import { IN_REVIEW } from "@/lib/aop/status";
import { useAnyUnsaved } from "@/lib/ui/unsaved";

export type SubmissionStatus =
  | "draft"
  | "md_review"
  | "submitted"
  | "finance_updated"
  | "approved"
  | "changes_requested";

const L = (v: number | string) => <Money v={v} />;
const signed = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;

const STANCE_STYLE: Record<string, { label: string; c: string; bg: string }> = {
  conservative: { label: "Conservative", c: "var(--ink-text)", bg: "rgb(var(--navy-rgb) / 0.08)" },
  moderate: { label: "Moderate", c: "var(--green)", bg: "rgb(var(--green-rgb) / 0.08)" },
  aggressive: { label: "Ambitious", c: "var(--red)", bg: "rgb(var(--red-rgb) / 0.08)" },
};

const STANCE_RATIONALE: Record<string, string> = {
  conservative: "Plan brokerage is roughly flat to the prior year (growth < 5%); the focus is on retaining existing business.",
  moderate: "Plan brokerage grows 5–18% over the prior year; a balanced growth target.",
  aggressive: "Plan brokerage grows > 18% over the prior year; an ambitious target that requires a supporting pipeline.",
};

const STATE: Record<SubmissionStatus, { label: string; tone: string; bg: string; desc: string }> = {
  draft: { label: "Draft", tone: "var(--text-3)", bg: "rgb(var(--text-3-rgb) / 0.08)", desc: "Not submitted. Complete your AOP and submit it for review." },
  md_review: { label: "With Managing Director", tone: "var(--purple)", bg: "rgb(var(--purple-rgb) / 0.08)", desc: "Your Managing Director approves the plan first. It is then reviewed by Finance." },
  submitted: { label: "Submitted", tone: "var(--gold)", bg: "rgb(var(--gold-rgb) / 0.09)", desc: "With Finance for Mid Office and Support cost." },
  finance_updated: { label: "With CEO / CFO", tone: "var(--ink-text)", bg: "rgb(var(--navy-rgb) / 0.08)", desc: "Finance has posted overhead. Awaiting CEO / CFO sign-off." },
  approved: { label: "Approved", tone: "var(--green)", bg: "rgb(var(--green-rgb) / 0.09)", desc: "Approved. This AOP is locked." },
  changes_requested: { label: "Revision requested", tone: "var(--red)", bg: "rgb(var(--red-rgb) / 0.09)", desc: "This AOP has been returned to you. Please revise and resubmit it." },
};

// Wording for people who can view a plan but not enter it.
const VIEWER_DESC: Partial<Record<SubmissionStatus, string>> = {
  draft: "The Business Head has not submitted this plan yet.",
  changes_requested: "Returned to the Business Head for revision.",
};

export default function AopSubmitBar({
  fiscalYear,
  businessUnitId,
  status,
  stance,
  operatingProfit,
  estimatedProfit,
  overheadCost,
  decisionNote,
  canSubmit,
  committedBrokerage,
  priorYearBrokerage,
  ownCost,
  growthPct,
}: {
  fiscalYear: string;
  businessUnitId: string;
  status: SubmissionStatus;
  stance: string | null;
  operatingProfit: number;
  estimatedProfit: number;
  overheadCost: number;
  decisionNote: string | null;
  canSubmit: boolean;
  committedBrokerage: number;
  priorYearBrokerage: number;
  ownCost: number;
  growthPct: number;
}) {
  const router = useRouter();
  const unsaved = useAnyUnsaved();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const st = STATE[status] ?? STATE.draft;
  const canAct = canSubmit && (status === "draft" || status === "changes_requested");
  const locked = IN_REVIEW.includes(status);
  const early = status === "md_review" || status === "submitted"; // before Finance adds its cost

  async function submit() {
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/aop/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fiscal_year: fiscalYear, business_unit_id: businessUnitId }),
    });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) { setMsg(`${data.error}`); return; }
    router.refresh();
  }

  const stance_ = stance ? STANCE_STYLE[stance] : null;

  return (
    <div className="rounded-2xl border p-4 mb-4" style={{ background: st.bg, borderColor: `color-mix(in srgb, ${st.tone} 20%, transparent)` }}>
      <div className="flex items-center gap-3 flex-wrap">
        <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-md text-white" style={{ background: st.tone }}>
          {st.label}
        </span>
        {stance_ && (
          <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-md"
            style={{ background: stance_.bg, color: stance_.c, border: `1px solid color-mix(in srgb, ${stance_.c} 27%, transparent)` }}>
            {stance_.label} plan
          </span>
        )}
        <span className="text-[12px] text-ink-muted flex-1 min-w-[200px]">{(!canSubmit && VIEWER_DESC[status]) || st.desc}</span>

        {canAct ? (
          <button onClick={submit} disabled={busy || unsaved}
            className="px-4 py-2 rounded-lg bg-edred text-white text-[12.5px] font-semibold hover:bg-edred-600 disabled:opacity-60 shadow-soft">
            {busy ? "Submitting…" : unsaved ? "Save your changes before submitting" : status === "changes_requested" ? "Resubmit for review" : "Submit for review"}
          </button>
        ) : locked ? (
          <span className="text-[11px] text-ink-subtle">Locked for review</span>
        ) : null}
      </div>

      {/* Snapshot economics once submitted */}
      {status !== "draft" && (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 mt-3 pt-3 border-t" style={{ borderColor: `color-mix(in srgb, ${st.tone} 13%, transparent)` }}>
          <Snap label="Operating Profit" value={L(operatingProfit)} sub="brokerage less own cost" />
          <Snap
            label="Mid Office & Support (Finance)"
            value={early ? "Pending" : L(overheadCost)}
            sub={early ? "awaiting Finance" : "posted by Finance"}
          />
          <Snap
            label="Estimated Profit"
            value={early ? "—" : L(estimatedProfit)}
            sub="after Mid Office and Support"
          />
        </div>
      )}

      {/* Post-submit analysis: what they've taken vs prior-year actual → stance verdict */}
      {status !== "draft" && (() => {
        const verdict = (stance as "conservative" | "moderate" | "aggressive" | null) ?? stanceFromGrowth(growthPct);
        const vs = STANCE_STYLE[verdict];
        const revDelta = committedBrokerage - priorYearBrokerage;
        const hasPrior = priorYearBrokerage > 0;
        return (
          <div className="mt-3 pt-3 border-t" style={{ borderColor: `color-mix(in srgb, ${st.tone} 13%, transparent)` }}>
            <div className="flex items-center gap-2 mb-2.5">
              <span className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle">
                AOP against prior-year actual
              </span>
              {vs && (
                <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-md"
                  style={{ background: vs.bg, color: vs.c, border: `1px solid color-mix(in srgb, ${vs.c} 27%, transparent)` }}>
                  {vs.label}
                </span>
              )}
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <Snap label="Planned revenue" value={L(committedBrokerage)} sub="committed brokerage" />
              <Snap
                label="Prior-year actual"
                value={hasPrior ? L(priorYearBrokerage) : "—"}
                sub={hasPrior ? "brokerage earned" : "new vertical, no prior year"}
              />
              <Snap label="Planned cost" value={L(ownCost)} sub="hiring + direct (own)" />
              <div>
                <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle">Growth vs prior year</div>
                <div className="font-mono text-[16px] font-bold mt-0.5" style={{ color: vs?.c ?? "var(--ink-text)" }}>
                  {hasPrior ? signed(growthPct) : "n/a"}
                </div>
                <div className="text-[11px] text-ink-muted mt-0.5">
                  {hasPrior ? <><Money v={revDelta} plus /> vs last year</> : "no basis to compare"}
                </div>
              </div>
            </div>
            {vs && (
              <div className="mt-2.5 text-[12px] rounded-lg px-3 py-2" style={{ background: vs.bg, color: vs.c, border: `1px solid color-mix(in srgb, ${vs.c} 20%, transparent)` }}>
                <b>{vs.label} plan.</b>{" "}
                {hasPrior
                  ? STANCE_RATIONALE[verdict]
                  : "No prior-year figures are available for comparison, so the AOP is classified as Conservative."}
              </div>
            )}
          </div>
        );
      })()}

      {status === "changes_requested" && decisionNote && (
        <div className="mt-3 text-[12px] text-edred bg-card/60 rounded-lg px-3 py-2 border border-edred/20">
          <b>Changes required:</b> {decisionNote}
        </div>
      )}
      {msg && <div className="mt-2 text-[12px] font-semibold text-edred">{msg}</div>}
    </div>
  );
}

function Snap({ label, value, sub }: { label: string; value: React.ReactNode; sub: React.ReactNode }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle">{label}</div>
      <div className="font-mono text-[16px] font-bold text-navy mt-0.5">{value}</div>
      <div className="text-[11px] text-ink-muted mt-0.5">{sub}</div>
    </div>
  );
}
