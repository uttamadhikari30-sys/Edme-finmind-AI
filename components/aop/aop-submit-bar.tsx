"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Money from "@/components/ui/money";
import { growthOn } from "@/lib/aop/base";
import { stanceFromGrowth } from "@/lib/aop/economics";
import { GROWTH_PROFILE, IN_REVIEW, planStatus } from "@/lib/aop/status";
import { shortOf } from "@/lib/aop/targets";
import { formatCurrencyLakhs } from "@/lib/currency";
import { dayLabel, istDate, leftLabel } from "@/lib/dept-costs/timeline";
import { ask } from "@/lib/ui/ask";
import { useAnyUnsaved } from "@/lib/ui/unsaved";
import { cn } from "@/lib/utils";

export type SubmissionStatus = "draft" | "md_review" | "submitted" | "finance_updated" | "approved" | "changes_requested";

const NEXT: Record<SubmissionStatus, { own: string; viewer?: string }> = {
  draft: { own: "Save the client plan and the cost plan, then submit them for review.", viewer: "The Business Head has not submitted this plan yet." },
  md_review: { own: "The Managing Director approves the plan first. Finance reviews it next." },
  submitted: { own: "Finance is adding mid office and support cost." },
  finance_updated: { own: "Finance has added mid office and support cost. The CEO or CFO approves next." },
  approved: { own: "The plan is approved and locked." },
  changes_requested: { own: "The plan was returned. Revise it and submit it again.", viewer: "Returned to the Business Head for revision." },
};

/** Where a vertical's AOP stands, what is in it, and the button that sends it for review. */
export default function AopSubmitBar({ fiscalYear, basisYear, businessUnitId, status, closed, canSubmit, hasPlan, due, note, target, gapNote, brokerage, base, fees, ownCost, overhead }: {
  fiscalYear: string; basisYear: string; businessUnitId: string; status: SubmissionStatus; /** The whole AOP is frozen or approved. */ closed: boolean; canSubmit: boolean; hasPlan: boolean;
  /** Last day of the submission cycle. */ due: string | null; /** What the approver asked to change. */ note: string | null;
  /** The revenue this vertical was asked to plan for; null when none is issued. */ target: number | null; /** Why the submitted plan is below it. */ gapNote: string | null;
  brokerage: number; /** This year's Latest Estimate revenue. */ base: number; /** Distribution fees, which a Retail vertical pays out of its brokerage. */ fees: number; ownCost: number; /** Mid office and support; null until Finance adds them. */ overhead: number | null;
}) {
  const router = useRouter(), unsaved = useAnyUnsaved(), [busy, setBusy] = useState(false), [msg, setMsg] = useState("");
  const st = planStatus(status), locked = closed || IN_REVIEW.includes(status), growth = growthOn(brokerage, base), profile = growth === null || !hasPlan ? null : GROWTH_PROFILE[stanceFromGrowth(growth)], cm1 = brokerage - fees - ownCost;
  const short = hasPlan ? shortOf(target, brokerage) : 0;

  async function submit() {
    const text = "The plan is locked while it is in review. It opens again only if it is returned to you.";
    const answer = await ask(short
      ? { title: `Submit the ${fiscalYear} AOP below the target?`, text: `The plan commits ${formatCurrencyLakhs(brokerage)}, which is ${formatCurrencyLakhs(short)} below the target of ${formatCurrencyLakhs(target!)}. ${text}`, action: "Submit", note: { label: "Reason for planning below the target", required: true } }
      : { title: `Submit the ${fiscalYear} AOP for review?`, text, action: "Submit" });
    if (!answer) return;
    setBusy(true); setMsg("");
    const res = await fetch("/api/aop/submit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fiscal_year: fiscalYear, business_unit_id: businessUnitId, gap_note: short ? answer.note : undefined }) }).catch(() => null);
    const out = res ? await res.json().catch(() => null) : null;
    setBusy(false);
    if (!res?.ok) return setMsg(out?.error ?? "The server did not respond. Please try again.");
    router.refresh();
  }

  return (
    <section aria-label="Where this AOP stands" className="fm-glass mb-4 rounded-[10px] px-5 py-4">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <span className={`pill ${st.pill}`}>{st.label}</span>
        <p className="min-w-[220px] flex-1 text-[13px] text-ink-muted">
          {closed && status !== "approved" ? `The ${fiscalYear} AOP is locked, so plans can no longer be changed or submitted.` : (!canSubmit && NEXT[status].viewer) || NEXT[status].own}
          {!locked && due && <> <span className="whitespace-nowrap">Due {dayLabel(due)}, {leftLabel(Math.round((Date.parse(due) - Date.parse(istDate())) / 864e5))}.</span></>}
        </p>
        {canSubmit && !locked && (
          <button type="button" onClick={submit} disabled={busy || unsaved || !hasPlan} className="rounded-lg bg-navy px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-60">
            {busy ? "Submitting…" : !hasPlan ? "Save the client plan first" : unsaved ? "Save your changes first" : status === "changes_requested" ? "Submit again" : "Submit for review"}
          </button>
        )}
      </div>
      {status === "changes_requested" && note && <p className="mt-3 rounded-lg border border-edred/20 bg-edred-50 px-3 py-2 text-[13px] text-edred"><b>Changes required:</b> {note}</p>}
      {msg && <p role="alert" className="mt-3 text-[13px] font-semibold text-edred">{msg}</p>}
      {!hasPlan && target !== null && <p className="mt-3 border-t border-[var(--border-2)] pt-3 text-[13.5px] text-ink">The {fiscalYear} revenue target is <b><Money v={target} /></b>{growthOn(target, base) === null ? "" : `, ${signed(growthOn(target, base)!)} on the ${basisYear} Latest Estimate`}.</p>}
      {hasPlan && (
        <dl className={cn("mt-4 grid grid-cols-2 gap-x-6 gap-y-3 border-t border-[var(--border-2)] pt-3 sm:grid-cols-3", ["xl:grid-cols-6", "xl:grid-cols-7", "xl:grid-cols-8"][Number(target !== null) + Number(fees > 0)])}>
          {target !== null && <Figure label="Revenue target" sub={short ? <span className="font-semibold text-edred"><Money v={short} /> below target</span> : <span className="font-semibold text-edgreen">{brokerage > target * 1.001 ? <><Money v={brokerage - target} /> above target</> : "On target"}</span>}><Money v={target} /></Figure>}
          <Figure label="Committed brokerage"><Money v={brokerage} /></Figure>
          <Figure label={`Growth on ${basisYear}`} sub={growth === null ? "No Latest Estimate to compare with" : undefined}>{growth === null ? "—" : signed(growth)}</Figure>
          {fees > 0 && <Figure label="Distribution fees"><Money v={fees} /></Figure>}
          <Figure label="Own cost"><Money v={ownCost} /></Figure>
          <Figure label="Contribution Margin 1"><Money v={cm1} /></Figure>
          <Figure label="Mid office and support">{overhead === null ? "Pending" : <Money v={overhead} />}</Figure>
          <Figure label="EBITDA">{overhead === null ? "Pending" : <Money v={cm1 - overhead} />}</Figure>
        </dl>
      )}
      {short > 0 && locked && gapNote && <p className="mt-3 text-[12.5px] text-ink-muted"><b>Reason for planning below the target:</b> {gapNote}</p>}
      {profile && <p className="mt-3 text-[12.5px] text-ink-subtle"><b className="text-ink-muted">{profile.label} plan.</b> {profile.why}</p>}
    </section>
  );
}

const signed = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;
const Figure = ({ label, sub, children }: { label: string; sub?: React.ReactNode; children: React.ReactNode }) => <div><dt className="text-[12.5px] text-ink-subtle">{label}</dt><dd className="mt-0.5 font-mono text-[17px] font-semibold text-ink">{children}</dd>{sub && <dd className="text-[12px] text-ink-subtle">{sub}</dd>}</div>;
