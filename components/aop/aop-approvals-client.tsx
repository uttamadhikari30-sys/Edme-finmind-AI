"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import AopVerticalDetail from "@/components/aop/aop-vertical-detail";
import { AmountInput } from "@/components/ui/amount-input";
import Money from "@/components/ui/money";
import Stat, { Stats } from "@/components/ui/stat";
import { EMPTY_DETAIL, type AopDetail } from "@/lib/aop-details";
import { growthOn } from "@/lib/aop/base";
import { stanceFromGrowth } from "@/lib/aop/economics";
import { CLEARED, GROWTH_PROFILE, IN_REVIEW, planStatus } from "@/lib/aop/status";
import { shortOf } from "@/lib/aop/targets";
import type { PlanRow } from "@/lib/aop/summary";
import { formatCurrencyLakhs } from "@/lib/currency";
import { dayLabel, istDate, leftLabel } from "@/lib/dept-costs/timeline";
import { unitLabel } from "@/lib/scope";
import { ask } from "@/lib/ui/ask";
import { cn } from "@/lib/utils";

/** Figures are worked out from the saved plan and cost, as on every other AOP page. */
export type ApprovalRow = PlanRow & { /** What was asked to change. */ note: string | null;
  /** Mid office and support cost that Finance entered here, and what the Allocation Rules share out: of the department sheets and of Payroll Cost. */ entered: number; shared: number };

const ACT = "whitespace-nowrap rounded-md px-2.5 py-1 text-[12.5px] font-semibold disabled:opacity-60", LINE = `${ACT} border border-[var(--border)] bg-card text-ink-muted hover:border-navy hover:text-navy`;
const signed = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;

export default function AopApprovalsClient({ fiscalYear, basisYear, nextYear, rows, details, isFinance, isBoard, locked, frozen, cycle }: {
  fiscalYear: string; basisYear: string; /** The year to plan next, once this one has begun. */ nextYear: string | null; rows: ApprovalRow[]; details: Record<string, AopDetail>; isFinance: boolean; isBoard: boolean;
  /** The whole AOP is frozen or approved. */ locked: boolean; /** Mid office and support cost no longer changes, and each Business Head sees it. */ frozen: boolean; cycle: { opensOn: string; dueOn: string } | null;
}) {
  const router = useRouter(), [busy, setBusy] = useState(""), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [typed, setTyped] = useState<Record<string, number>>({}), [openId, setOpenId] = useState<string | null>(null), [dueOn, setDueOn] = useState(cycle?.dueOn ?? ""), [nextDue, setNextDue] = useState("");
  const opened = rows.find((r) => r.id === openId) ?? null;

  const sent = rows.filter((r) => CLEARED.includes(r.status)), costed = sent.filter((r) => r.status !== "submitted"), approved = rows.filter((r) => r.status === "approved").length, withMd = rows.filter((r) => r.status === "md_review").length;
  const sum = (list: ApprovalRow[], f: (r: ApprovalRow) => number) => list.reduce((t, r) => t + f(r), 0), growth = growthOn(sum(sent, (r) => r.revenue), sum(sent, (r) => r.base));

  async function post(url: string, body: object, key: string, done: string) {
    setBusy(key); setMsg(null);
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fiscal_year: fiscalYear, ...body }) }).catch(() => null);
    const out = res ? await res.json().catch(() => null) : null;
    setBusy("");
    setMsg(res?.ok ? { ok: true, text: out?.note ?? done } : { ok: false, text: out?.error ?? "The server did not respond. Please try again." });
    if (res?.ok || res?.status === 409) router.refresh();
    return !!res?.ok;
  }
  /** An amount typed here is done with once it is saved, or once the plan has gone back. */
  const clear = (id: string) => setTyped(({ [id]: _, ...rest }) => rest);
  const setCycle = (action: "open" | "close") => post("/api/aop/cycle", { action, due_on: dueOn }, "cycle", action === "open" ? `Plans are due on ${dayLabel(dueOn)}.` : "The submission cycle is closed. Reminders have stopped.");
  async function startNext() {
    if (await ask({ title: `Start planning ${nextYear}?`, text: `The AOP pages then show ${nextYear}, and each Business Head is asked to submit a plan by ${dayLabel(nextDue)}.${locked ? "" : ` The ${fiscalYear} AOP is not approved yet, and these pages will no longer show it.`}`, action: "Open the cycle", danger: !locked })) await post("/api/aop/cycle", { fiscal_year: nextYear, action: "open", due_on: nextDue }, "cycle", `Plans for ${nextYear} are due on ${dayLabel(nextDue)}.`);
  }
  const remind = (r: ApprovalRow) => post("/api/aop/send-reminder", { business_unit_id: r.id }, r.id, `A reminder was sent for ${unitLabel(r)}.`);
  const costOf = (r: ApprovalRow) => (frozen ? r.entered : typed[r.id] ?? r.entered); // Finance's own part

  async function setFrozen(action: "freeze" | "reopen") {
    if (rows.some((r) => ["submitted", "finance_updated"].includes(r.status) && costOf(r) !== r.entered)) return setMsg({ ok: false, text: "Save the amounts you have typed before you freeze the cost." });
    if (await ask(action === "freeze"
      ? { title: `Freeze mid office and support cost for ${fiscalYear}?`, text: "Each Business Head will then see the full P&L, with this cost in it.", action: "Freeze" }
      : { title: `Reopen mid office and support cost for ${fiscalYear}?`, text: "The amounts can then be changed again, and Business Heads no longer see them.", action: "Reopen" }))
      await post("/api/aop/freeze-overhead", { action }, "cost", action === "freeze" ? "Mid office and support cost is frozen. Business Heads now see the full P&L." : "Mid office and support cost is open for changes again.");
  }

  async function addCost(r: ApprovalRow) {
    const cost = costOf(r);
    if (!cost && !(await ask(r.shared
      ? { title: `Only shared cost for ${unitLabel(r)}?`, text: `The plan goes to the CEO / CFO with ${formatCurrencyLakhs(r.shared)} of payroll and department cost by the Allocation Rules, and no other mid office and support cost. You can change it until it is approved.`, action: "Continue" }
      : { title: `No mid office and support cost for ${unitLabel(r)}?`, text: "The plan goes to the CEO / CFO with nil cost. You can change it until it is approved.", action: "Continue with nil" }))) return;
    const saved = await post("/api/aop/finance-update", { business_unit_id: r.id, overhead_cost: cost }, r.id, `Mid office and support cost is added to ${unitLabel(r)}. It is ready for approval.`);
    if (saved) clear(r.id);
  }
  async function approve(r: ApprovalRow) {
    if (!(await ask({ title: `Approve the ${fiscalYear} AOP of ${unitLabel(r)}?`, text: `Committed brokerage ${formatCurrencyLakhs(r.revenue)}${shortOf(r.target, r.revenue) ? `, ${formatCurrencyLakhs(shortOf(r.target, r.revenue))} below the target,` : ""} and EBITDA ${formatCurrencyLakhs(r.profit)}. The plan is locked once it is approved.`, action: "Approve" }))) return;
    await post("/api/aop/approve", { business_unit_id: r.id, action: "approve", profit: r.profit }, r.id, `The AOP of ${unitLabel(r)} is approved.`);
  }
  async function giveBack(r: ApprovalRow) {
    const answer = await ask({ title: `Return the ${fiscalYear} AOP of ${unitLabel(r)}?`, text: r.status === "approved" ? "Its approval is taken back, and the Business Head can change the plan and submit it again." : "The Business Head can change the plan and submit it again.", action: "Return for revision", note: { label: "Changes required", required: true } });
    if (answer && (await post("/api/aop/approve", { business_unit_id: r.id, action: "request_changes", note: answer.note }, r.id, `The AOP of ${unitLabel(r)} was returned for revision.`))) clear(r.id);
  }

  const left = cycle ? Math.round((Date.parse(cycle.dueOn) - Date.parse(istDate())) / 864e5) : 0, pending = rows.filter((r) => ["not_submitted", "draft", "changes_requested"].includes(r.status)).length;
  const none = <span className="text-ink-subtle">—</span>, withTarget = rows.some((r) => r.target !== null), withFees = rows.some((r) => r.fees > 0);

  return (
    <div className="space-y-4">
      <section aria-label="Submission cycle" className="fm-glass flex flex-wrap items-center gap-3 rounded-[10px] px-5 py-4">
        <div className="min-w-[240px] flex-1">
          <p className={cn("text-[14px] font-semibold", cycle && left < 0 && pending ? "text-edred" : "text-ink")}>
            {!cycle ? "No submission cycle is open" : `Due ${dayLabel(cycle.dueOn)}, ${leftLabel(left)}`}{cycle && `. ${pending ? `${pending} of ${rows.length} verticals are pending` : "Every vertical has submitted"}`}
          </p>
          <p className="mt-0.5 max-w-[150ch] text-[12.5px] text-ink-muted">
            {cycle ? "A reminder goes every morning to the Business Head and the reporting manager, with Finance and the CFO copied. The CEO is copied from 3 days before the due date, and the Owner from the day after it." : "Set a due date to open the cycle and start daily reminders."}
          </p>
        </div>
        {isFinance && nextYear && (
          <div className="order-last flex w-full flex-wrap items-center gap-2 border-t border-[var(--border-2)] pt-3 text-[12.5px]">
            <label className="mr-auto font-semibold text-ink-muted">{fiscalYear} has begun. To start planning {nextYear}, choose its due date
              <input type="date" min={istDate()} value={nextDue} onChange={(e) => setNextDue(e.target.value)} className="ml-2 rounded-lg border border-[var(--border)] bg-card px-2 py-1.5 text-[12.5px] text-ink" />
            </label>
            {nextDue && <button type="button" onClick={startNext} disabled={!!busy} className="rounded-lg bg-navy px-3.5 py-2 text-[12.5px] font-semibold text-white disabled:opacity-60">Open the {nextYear} cycle</button>}
          </div>
        )}
        {isFinance && !locked && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-[12.5px] font-semibold text-ink-muted">Due date
              <input type="date" min={istDate()} value={dueOn} onChange={(e) => setDueOn(e.target.value)} className="ml-2 rounded-lg border border-[var(--border)] bg-card px-2 py-1.5 text-[12.5px] text-ink" />
            </label>
            {dueOn && dueOn !== cycle?.dueOn && <button type="button" onClick={() => setCycle("open")} disabled={!!busy} className="rounded-lg bg-navy px-3.5 py-2 text-[12.5px] font-semibold text-white disabled:opacity-60">{cycle ? "Change date" : "Open the cycle"}</button>}
            {cycle && <button type="button" onClick={() => setCycle("close")} disabled={!!busy} className="rounded-lg border border-[var(--border)] bg-card px-3.5 py-2 text-[12.5px] font-semibold text-ink-muted hover:border-navy disabled:opacity-60">Close the cycle</button>}
          </div>
        )}
      </section>

      {msg && <p role="status" className={cn("rounded-lg border px-4 py-2.5 text-[13px] font-semibold", msg.ok ? "border-edgreen/20 bg-edgreen-50 text-edgreen" : "border-edred/20 bg-edred-50 text-edred")}>{msg.text}</p>}

      <Stats>
        <Stat label="Plans submitted" value={`${rows.filter((r) => IN_REVIEW.includes(r.status)).length} of ${rows.length}`} sub={`${withMd ? `${withMd} with the Managing Director, ` : ""}${approved} approved`} />
        <Stat label="Committed brokerage" value={<Money v={sum(sent, (r) => r.revenue)} />} sub={growth === null ? "Plans that are with Finance or further" : `${signed(growth)} on the ${basisYear} Latest Estimate`} />
        <Stat label="Mid office and support" value={<Money v={sum(costed, (r) => r.overhead)} />} sub={sum(costed, (r) => r.shared) ? <><Money v={sum(costed, (r) => r.shared)} /> shared by the Allocation Rules, the rest by Finance</> : "Added by Finance"} />
        <Stat label="EBITDA" value={<Money v={sum(costed, (r) => r.profit)} />} sub={`${costed.length} ${costed.length === 1 ? "vertical" : "verticals"} with all costs`} />
      </Stats>

      <Card>
        <CardHeader title="Vertical plans" tag={{ label: `${rows.length} verticals` }} right={locked ? <span className="pill pill-plain">Locked</span> : undefined} />
        {isFinance && !locked && (frozen || rows.some((r) => r.entered + r.shared > 0)) && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[var(--border-2)] px-5 py-3">
            <p className="min-w-[240px] flex-1 text-[13px] text-ink-muted"><b className="font-semibold text-ink">Mid office and support cost is {frozen ? "frozen" : "open"}.</b> {frozen ? "Business Heads see the full P&L with it, and the amounts no longer change." : "Business Heads see it in their P&L once it is frozen."}</p>
            <button type="button" onClick={() => setFrozen(frozen ? "reopen" : "freeze")} disabled={!!busy} className={cn("rounded-lg px-3.5 py-2 text-[12.5px] font-semibold disabled:opacity-60", frozen ? "border border-[var(--border)] bg-card text-ink-muted hover:border-navy hover:text-navy" : "bg-navy text-white")}>{busy === "cost" ? "Saving…" : frozen ? "Reopen cost" : "Freeze cost"}</button>
          </div>
        )}
        <CardBody className="overflow-x-auto p-0">
          <table className="fm-table fm-sheet">
            <thead><tr><th className="pin">Vertical</th><th>Status</th><th className="r hi">Committed brokerage</th>{withTarget && <th className="r">Target</th>}<th className="r hi">Growth</th>{withFees && <th className="r">Distribution fees</th>}<th className="r">Own cost</th><th className="r">Contribution Margin 1</th><th className="r">Mid office and support</th><th className="r hi">EBITDA</th><th>Action</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const st = planStatus(r.status), plan = r.clientCount > 0, mine = busy === r.id, inFinance = r.status === "submitted" || r.status === "finance_updated", withCost = r.status === "finance_updated" || r.status === "approved";
                const waiting = ["not_submitted", "draft", "changes_requested"].includes(r.status), canCost = isFinance && inFinance && !locked;
                return (
                  <tr key={r.id} className={cn(waiting && "text-ink-muted")}>
                    <td className="pin whitespace-nowrap"><button type="button" onClick={() => setOpenId(r.id)} title="Clients, cost and P&L of this vertical" className="text-left font-semibold text-navy underline-offset-2 hover:underline">{r.name}</button><span className="block text-[12px] text-ink-subtle">{r.code}</span></td>
                    <td><span className={`pill ${st.pill}`}>{st.label}</span>{r.note && <span className="mt-1 block max-w-[220px] text-[12px] text-ink-subtle">{r.note}</span>}{r.gapNote && !waiting && <span className="mt-1 block max-w-[220px] text-[12px] text-ink-subtle"><b>Below target:</b> {r.gapNote}</span>}</td>
                    <td className="r font-semibold">{plan ? <Money v={r.revenue} /> : none}</td>
                    {withTarget && <td className="r">{r.target === null ? none : <><Money v={r.target} />{plan && <span className={cn("block whitespace-nowrap font-sans text-[12px] font-semibold", shortOf(r.target, r.revenue) ? "text-edred" : "text-edgreen")}>{shortOf(r.target, r.revenue) ? <><Money v={shortOf(r.target, r.revenue)} /> below</> : r.revenue > r.target * 1.001 ? <><Money v={r.revenue - r.target} /> above</> : "On target"}</span>}</>}</td>}
                    <td className="r">{r.growth === null ? none : <>{signed(r.growth)}<span className="block font-sans text-[12px] text-ink-subtle">{GROWTH_PROFILE[stanceFromGrowth(r.growth)].label}</span></>}</td>
                    {withFees && <td className="r">{r.fees ? <Money v={r.fees} /> : none}</td>}
                    <td className="r">{r.ownCost ? <Money v={r.ownCost} /> : none}</td>
                    <td className="r">{plan ? <Money v={r.revenue - r.fees - r.ownCost} /> : none}</td>
                    <td className="r">
                      {canCost && !frozen ? <AmountInput label={`Mid office and support cost, ${unitLabel(r)}`} value={costOf(r)} onChange={(v) => setTyped((t) => ({ ...t, [r.id]: v }))} />
                        : canCost || withCost ? <Money v={r.overhead} /> : none}
                      {r.shared > 0 && (canCost || withCost) && <span className="ml-auto block max-w-[170px] font-sans text-[12px] text-ink-subtle">{canCost && !frozen ? "plus" : "with"} <Money v={r.shared} /> by the Allocation Rules</span>}
                    </td>
                    <td className="r font-semibold">{withCost ? <Money v={r.profit} /> : none}</td>
                    <td>
                      {locked ? <span className="text-[12.5px] text-ink-subtle">—</span> : (
                        <div className="flex items-center gap-1.5">
                          {canCost && (r.status === "submitted" || costOf(r) !== r.entered) && <button type="button" onClick={() => addCost(r)} disabled={!!busy} className={`${ACT} bg-navy text-white`}>{mine ? "Saving…" : r.status === "submitted" ? "Add cost" : "Update cost"}</button>}
                          {isBoard && r.status === "finance_updated" && costOf(r) === r.entered && <button type="button" onClick={() => approve(r)} disabled={!!busy} className={`${ACT} bg-navy text-white`}>{mine ? "Saving…" : "Approve"}</button>}
                          {isBoard && (inFinance || r.status === "approved") && <button type="button" onClick={() => giveBack(r)} disabled={!!busy} title="Return for revision" className={LINE}>Return</button>}
                          {r.status === "md_review" && <Link href="/md-review" title="Managing Director P&L" className={LINE}>Open review</Link>}
                          {waiting && (isFinance ? <button type="button" onClick={() => remind(r)} disabled={!!busy} className={LINE}>{mine ? "Sending…" : "Send reminder"}</button> : <span className="text-[12.5px] text-ink-subtle">With the Business Head</span>)}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
              {rows.length === 0 && <tr><td colSpan={11} className="py-6 text-center text-ink-subtle">No verticals have been added yet.</td></tr>}
            </tbody>
          </table>
        </CardBody>
        <p className="px-5 py-3 text-[12.5px] text-ink-subtle">
          {locked ? `The ${fiscalYear} AOP is locked. Reopen it in Board Review to change a plan.` : "The Business Head submits, the Managing Director approves, Finance adds mid office and support cost, and the CEO or CFO approves. A plan that is returned opens again for the Business Head."} Growth is measured on the {basisYear} Latest Estimate.
        </p>
      </Card>

      <AopVerticalDetail title={opened ? unitLabel(opened) : ""} subtitle={`${fiscalYear} AOP`} detail={opened ? details[opened.id] ?? EMPTY_DETAIL : null} onClose={() => setOpenId(null)} />
    </div>
  );
}
