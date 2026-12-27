"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import AopVerticalDetail from "@/components/aop/aop-vertical-detail";
import type { AopDetail } from "@/lib/aop-details";
import Money from "@/components/ui/money";
import Stat from "@/components/ui/stat";
import Link from "next/link";
import { CLEARED } from "@/lib/aop/status";
import { dayLabel } from "@/lib/dept-costs/timeline";

export type ApprovalStatus =
  | "not_submitted"
  | "draft"
  | "md_review"
  | "submitted"
  | "finance_updated"
  | "approved"
  | "changes_requested";

export type ApprovalRow = {
  bu_id: string;
  code: string;
  name: string;
  status: ApprovalStatus;
  stance: string | null;
  committed_brokerage: number;
  own_cost: number;
  operating_profit: number;
  overhead_cost: number;
  estimated_profit: number;
  growth_pct: number;
  /** Mid & support cost already in the Cost Planner, and whether it has its own lines there. */
  planned_overhead: number;
  overhead_from_planner: boolean;
  submitted_at: string | null;
};

const L = (v: number | string) => <Money v={v} />;

export const STATUS_PILL: Record<ApprovalStatus, { label: string; cls: string }> = {
  not_submitted: { label: "Not submitted", cls: "bg-ink-subtle/10 text-ink-subtle" },
  draft: { label: "Draft", cls: "bg-ink-subtle/10 text-ink-subtle" },
  md_review: { label: "With Managing Director", cls: "bg-edpurple/10 text-edpurple" },
  submitted: { label: "With Finance", cls: "bg-gold/15 text-gold" },
  finance_updated: { label: "With CEO / CFO", cls: "bg-navy/10 text-navy" },
  approved: { label: "Approved", cls: "bg-edgreen/15 text-edgreen" },
  changes_requested: { label: "Revision requested", cls: "bg-edred/10 text-edred" },
};

const STANCE_PILL: Record<string, string> = {
  conservative: "bg-navy/10 text-navy",
  moderate: "bg-edgreen/15 text-edgreen",
  aggressive: "bg-edred/10 text-edred",
};

export type Cycle = { opensOn: string; dueOn: string; daysLeft: number; daysPending: number };

export default function AopApprovalsClient({
  fiscalYear,
  rows,
  details = {},
  isFinance,
  isBoard,
  cycle,
}: {
  fiscalYear: string;
  rows: ApprovalRow[];
  details?: Record<string, AopDetail>;
  isFinance: boolean;
  isBoard: boolean;
  cycle: Cycle | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);
  const [ohDraft, setOhDraft] = useState<Record<string, number>>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const openRow = rows.find((r) => r.bu_id === openId) ?? null;

  const totals = useMemo(() => {
    const t = { committed: 0, overhead: 0, estimated: 0, operating: 0 };
    let approved = 0, submittedPlus = 0;
    rows.forEach((r) => {
      const inPlay = CLEARED.includes(r.status);
      if (inPlay) {
        t.committed += r.committed_brokerage;
        t.overhead += r.overhead_cost;
        t.operating += r.operating_profit;
        t.estimated += r.estimated_profit;
        submittedPlus++;
      }
      if (r.status === "approved") approved++;
    });
    return { ...t, approved, submittedPlus };
  }, [rows]);

  async function post(url: string, body: any, key: string, okText?: string) {
    setBusy(key);
    setMsg(null);
    setOkMsg(null);
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = await res.json();
    setBusy(null);
    if (!res.ok) { setMsg(`${data.error}`); return; }
    if (okText) setOkMsg(data.note ? `✓ ${data.note}` : `✓ ${okText}`);
    router.refresh();
  }

  const [dueOn, setDueOn] = useState(cycle?.dueOn ?? "");
  function startCycle() {
    post("/api/aop/cycle", { fiscal_year: fiscalYear, action: "open", due_on: dueOn }, "cycle", `Plans are due on ${dayLabel(dueOn)}.`);
  }
  function closeCycle() {
    post("/api/aop/cycle", { fiscal_year: fiscalYear, action: "close" }, "cycle", "AOP cycle closed.");
  }
  function remind(r: ApprovalRow) {
    post("/api/aop/send-reminder", { fiscal_year: fiscalYear, business_unit_id: r.bu_id }, `rem-${r.bu_id}`, "Reminder queued.");
  }

  function financePost(r: ApprovalRow) {
    const overhead = r.overhead_from_planner ? r.planned_overhead : ohDraft[r.bu_id] ?? r.planned_overhead;
    if (!overhead && !window.confirm(`Confirm nil Mid Office and Support cost for ${r.name}?`)) return;
    post("/api/aop/finance-update", { fiscal_year: fiscalYear, business_unit_id: r.bu_id, overhead_cost: overhead }, `fin-${r.bu_id}`);
  }
  function decide(r: ApprovalRow, action: "approve" | "request_changes") {
    let note: string | null = null;
    if (action === "request_changes") {
      note = window.prompt("Note to the Business Head (optional):");
      if (note === null) return; // cancelled
    }
    post("/api/aop/approve", { fiscal_year: fiscalYear, business_unit_id: r.bu_id, action, note }, `dec-${r.bu_id}`);
  }

  const totalVerticals = rows.length;
  const pendingCount = rows.filter((r) => ["not_submitted", "draft", "changes_requested"].includes(r.status)).length;

  const overdue = !!cycle && cycle.daysLeft < 0;
  const cycleTone = !cycle ? "var(--text-3)" : overdue ? "var(--red)" : cycle.daysLeft <= 3 ? "var(--gold)" : "var(--green)";

  return (
    <div className="space-y-4">
      {/* Submission cycle / reminder control */}
      <div className="rounded-2xl border p-4 flex items-center gap-3 flex-wrap" style={{ background: `color-mix(in srgb, ${cycleTone} 6%, transparent)`, borderColor: `color-mix(in srgb, ${cycleTone} 20%, transparent)` }}>
        <div className="flex-1 min-w-[220px]">
          {cycle ? (
            <>
              <div className="text-[13px] font-bold" style={{ color: cycleTone }}>
                {overdue
                  ? `AOP window closed ${Math.abs(cycle.daysLeft)} days ago, ${pendingCount} verticals pending`
                  : `${cycle.daysLeft === 0 ? "Due today" : `${cycle.daysLeft} days left`}, ${pendingCount} of ${totalVerticals} verticals pending`}
              </div>
              <div className="text-[11px] text-ink-muted mt-0.5">
                Opened {dayLabel(cycle.opensOn)}, due {dayLabel(cycle.dueOn)}. Reminders go every morning to the Business Head and reporting manager, with Finance and the CFO copied. The CEO is copied from 3 days before the due date, and the Owner from the due date.
              </div>
            </>
          ) : (
            <>
              <div className="text-[13px] font-bold text-ink">No AOP submission cycle is open.</div>
              <div className="text-[11px] text-ink-muted mt-0.5">Set a due date to begin daily reminders.</div>
            </>
          )}
        </div>
        {isFinance && (
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-[12px] font-semibold text-ink-muted">Due date
              <input type="date" value={dueOn} onChange={(e) => setDueOn(e.target.value)} className="ml-2 rounded-lg border border-[var(--border)] bg-card px-2 py-1.5 text-[12.5px] text-ink" />
            </label>
            {dueOn && dueOn !== cycle?.dueOn && (
              <button onClick={startCycle} disabled={busy === "cycle"} className="rounded-lg bg-navy px-3.5 py-2 text-[12px] font-semibold text-white disabled:opacity-60">{cycle ? "Change date" : "Open the cycle"}</button>
            )}
            {cycle && (
              <button onClick={closeCycle} disabled={busy === "cycle"} className="rounded-lg border border-[var(--border)] bg-card px-3.5 py-2 text-[12px] font-semibold text-ink-muted hover:border-edred hover:text-edred disabled:opacity-60">Close cycle</button>
            )}
          </div>
        )}
      </div>

      {okMsg && <div className="text-[12.5px] font-semibold rounded-lg px-4 py-2.5 bg-edgreen-50 text-edgreen border border-edgreen/20">{okMsg}</div>}

      {/* Company rollup */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="In review / approved" value={`${totals.submittedPlus} / ${totalVerticals}`} sub="verticals submitted" tone="navy" />
        <Stat label="Committed Brokerage" value={L(totals.committed)} sub="submitted verticals" tone="green" />
        <Stat label="Mid Office & Support (posted)" value={L(totals.overhead)} sub="by Finance" tone="gold" />
        <Stat label="Estimated Profit" value={L(totals.estimated)} sub={`${totals.approved} approved`} tone={totals.estimated >= 0 ? "navy" : "red"} />
      </div>

      <Card>
        <CardHeader
          title="Vertical sign-off"
          tag={{ label: `${totalVerticals} verticals`, tone: "navy" }}
        />
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead>
                <tr>
                  <th>Vertical</th>
                  <th>Status</th>
                  <th>Growth Profile</th>
                  <th className="r">Committed</th>
                  <th className="r">Operating Profit</th>
                  <th className="r">Mid &amp; Support</th>
                  <th className="r">Estimated Profit</th>
                  <th className="r">Growth</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const pill = STATUS_PILL[r.status];
                  const canFinance = isFinance && (r.status === "submitted" || r.status === "finance_updated");
                  const canApprove = isBoard && r.status === "finance_updated";
                  const canSendBack = isBoard && (r.status === "submitted" || r.status === "finance_updated");
                  const waiting = r.status === "not_submitted" || r.status === "draft" || r.status === "changes_requested";
                  return (
                    <tr key={r.bu_id}>
                      <td className="font-semibold whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setOpenId(r.bu_id)}
                          className="inline-flex items-center gap-1.5 text-left hover:underline underline-offset-2"
                          title="View customer, cost & P&L detail"
                        >
                          <span className="pill pill-navy">{r.code}</span>
                          <span className="text-navy">{r.name}</span>
                        </button>
                      </td>
                      <td><span className={`pill ${pill.cls}`}>{pill.label}</span></td>
                      <td>
                        {r.stance ? <span className={`pill ${STANCE_PILL[r.stance] ?? ""}`}>{r.stance === "aggressive" ? "ambitious" : r.stance}</span> : <span className="text-ink-subtle">—</span>}
                      </td>
                      <td className="r font-mono text-edgreen font-semibold">{r.committed_brokerage ? L(r.committed_brokerage) : "—"}</td>
                      <td className="r font-mono">{r.status === "not_submitted" ? "—" : L(r.operating_profit)}</td>
                      <td className="r font-mono">
                        {canFinance && r.overhead_from_planner ? (
                          <Link href="/aop-costs" title="From the Cost Planner. Open it to change the amount" className="underline decoration-dotted underline-offset-2">{L(r.planned_overhead)}</Link>
                        ) : canFinance ? (
                          <input
                            type="number"
                            className="num-plain w-24 rounded-md border border-[var(--border)] bg-card px-2 py-1 text-[12px] text-right font-mono focus:border-navy outline-none"
                            value={ohDraft[r.bu_id] ?? r.planned_overhead}
                            onChange={(e) => setOhDraft((d) => ({ ...d, [r.bu_id]: Number(e.target.value) }))}
                          />
                        ) : r.overhead_cost ? (
                          L(r.overhead_cost)
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className={`r font-mono font-semibold ${r.estimated_profit >= 0 ? "text-navy" : "text-edred"}`}>
                        {["not_submitted", "md_review", "submitted"].includes(r.status) ? "—" : L(r.estimated_profit)}
                      </td>
                      <td className={`r font-mono ${r.growth_pct >= 0 ? "text-edgreen" : "text-edred"}`}>
                        {r.status === "not_submitted" ? "—" : `${r.growth_pct >= 0 ? "+" : ""}${r.growth_pct.toFixed(1)}%`}
                      </td>
                      <td>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {canFinance && (
                            <button onClick={() => financePost(r)} disabled={busy === `fin-${r.bu_id}`}
                              className="px-2.5 py-1 rounded-md bg-navy text-white text-[11px] font-semibold hover:opacity-90 disabled:opacity-60">
                              {busy === `fin-${r.bu_id}` ? "…" : r.status === "finance_updated" ? "Update cost" : "Post cost"}
                            </button>
                          )}
                          {canApprove && (
                            <button onClick={() => decide(r, "approve")} disabled={busy === `dec-${r.bu_id}`}
                              className="px-2.5 py-1 rounded-md bg-edgreen text-white text-[11px] font-semibold hover:brightness-110 disabled:opacity-60">
                              {busy === `dec-${r.bu_id}` ? "…" : "Approve"}
                            </button>
                          )}
                          {canSendBack && (
                            <button onClick={() => decide(r, "request_changes")} disabled={busy === `dec-${r.bu_id}`}
                              className="px-2.5 py-1 rounded-md border border-edred/40 text-edred text-[11px] font-semibold hover:bg-edred-50">
                              Request revision
                            </button>
                          )}
                          {r.status === "approved" && <span className="text-[11px] text-edgreen font-semibold">✓ Approved</span>}
                          {r.status === "md_review" && <Link href="/md-review" className="text-[12px] font-semibold text-navy hover:underline">With the Managing Director</Link>}
                          {waiting && isFinance && (
                            <button onClick={() => remind(r)} disabled={busy === `rem-${r.bu_id}`}
                              className="px-2.5 py-1 rounded-md border border-navy/30 text-navy text-[11px] font-semibold hover:bg-navy/5 disabled:opacity-60">
                              {busy === `rem-${r.bu_id}` ? "…" : "Remind"}
                            </button>
                          )}
                          {waiting && !isFinance && <span className="text-[11px] text-ink-subtle">With Business Head</span>}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {rows.length === 0 && (
                  <tr><td colSpan={9} className="text-center text-ink-subtle py-6">No verticals to display.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </CardBody>
      </Card>

      {msg && <div className="text-[12.5px] font-semibold rounded-lg px-4 py-2.5 bg-edred-50 text-edred border border-edred/20">{msg}</div>}
      <p className="text-[11px] text-ink-muted">
        Flow per vertical: the Business Head <b>submits</b> → their <b>Managing Director</b> approves → Finance posts <b>mid &amp; support</b> cost (Estimated Profit updates) →
        CEO/CFO <b>approve</b> or <b>request changes</b> (which reopens the AOP for the Business Head). Approval requires Finance's cost to be posted.
        Select any vertical name for its customer, cost &amp; P&amp;L detail.
      </p>

      <AopVerticalDetail
        title={openRow ? `${openRow.code} · ${openRow.name}` : ""}
        subtitle={`AOP Approvals · ${fiscalYear}`}
        detail={openId ? details[openId] ?? EMPTY : null}
        onClose={() => setOpenId(null)}
      />
    </div>
  );
}

export const EMPTY: AopDetail = { customers: [], costs: [], brokerage: 0, ownCost: 0, midOffice: 0, support: 0, overhead: 0, cm1: 0, cm2: 0, profit: 0, margin: 0, premiumTotal: 0, clientCount: 0 };

