"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { SETUP_028 } from "@/lib/setup";
import { ask } from "@/lib/ui/ask";

type Status = "draft" | "frozen" | "approved";
type Action = "freeze" | "approve" | "reopen";
const BADGE: Record<Status, { label: string; cls: string }> = {
  approved: { label: "Approved by the Board", cls: "bg-edgreen/10 text-edgreen border-edgreen/30" },
  frozen: { label: "Frozen", cls: "bg-gold/10 text-gold border-gold/30" },
  draft: { label: "Open for entry", cls: "bg-navy/10 text-navy border-navy/30" },
};

export default function FreezeControl({ fiscalYear, status, approved, verticals }: { fiscalYear: string; status: Status; /** Verticals whose plan is approved, out of all. */ approved: number; verticals: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState<Action | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const waiting = verticals - approved, mis = SETUP_028 ? " MIS then compares actuals with it, by vertical, account and month." : "";

  async function act(action: Action) {
    const question = {
      freeze: { title: `Freeze the ${fiscalYear} AOP?`, text: "Business Heads and Finance will not be able to change plans until it is reopened.", action: "Freeze AOP" },
      approve: {
        title: `Approve the ${fiscalYear} AOP for the Board?`,
        text: waiting ? `${waiting} of ${verticals} verticals do not have an approved plan yet. Their figures are not final.${mis}` : `All ${verticals} vertical plans are approved. The AOP will be locked.${mis}`,
        action: waiting ? "Approve with plans outstanding" : "Approve", danger: waiting > 0,
      },
      reopen: { title: `Reopen the ${fiscalYear} AOP?`, text: "Business Heads and Finance will be able to change the figures again.", action: "Reopen", danger: true },
    }[action];
    if (!(await ask(question))) return;
    setBusy(action); setMsg(null);
    try {
      const res = await fetch("/api/aop/freeze", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fiscal_year: fiscalYear, action, outstanding: waiting }) });
      const data = await res.json().catch(() => ({}));
      if (res.ok) router.refresh();
      else setMsg(data.error ?? "The AOP was not changed. Please try again.");
    } catch {
      setMsg("The AOP was not changed. Please check your connection and try again.");
    }
    setBusy(null);
  }

  const btn = "rounded-lg px-4 py-2 text-[12.5px] font-semibold disabled:opacity-60";
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className={`rounded-lg border px-3 py-1.5 text-[12px] font-bold ${BADGE[status].cls}`}>{BADGE[status].label}</span>
      <span className="text-[12.5px] text-ink-muted">{waiting ? `${approved} of ${verticals} vertical plans approved` : "Every vertical plan is approved"}</span>
      <div className="flex-1" />
      {status === "draft" && <button onClick={() => act("freeze")} disabled={!!busy} className={`${btn} border border-[var(--border)] bg-card text-ink-muted hover:text-navy`}>{busy === "freeze" ? "Freezing…" : "Freeze AOP"}</button>}
      {status !== "approved" && <button onClick={() => act("approve")} disabled={!!busy} className={`${btn} bg-navy text-white hover:brightness-110`}>{busy === "approve" ? "Approving…" : "Approve for the Board"}</button>}
      {status !== "draft" && <button onClick={() => act("reopen")} disabled={!!busy} className={`${btn} border border-edred/40 text-edred hover:bg-edred-50`}>{busy === "reopen" ? "Reopening…" : "Reopen for editing"}</button>}
      {msg && <p role="alert" className="w-full text-[12.5px] font-semibold text-edred">{msg}</p>}
    </div>
  );
}
