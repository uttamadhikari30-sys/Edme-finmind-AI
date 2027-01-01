"use client";

import { ask } from "@/lib/ui/ask";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { headOf, unitOf, type Actor, type Sheet, type SheetId, type Vertical } from "@/lib/dept-costs/model";
import { aopDue, dayLabel, dueLabel, leftLabel, toSubmit, type Deadline, type Due } from "@/lib/dept-costs/timeline";

export type Dates = { deadlines: Deadline[]; today: string; emailOn: boolean };

/** One line under a status: when the current step is due. */
export function DueLine({ at: x, className }: { at: Due | null | undefined; className?: string }) {
  if (!x) return null;
  return <div className={cn("text-[12px]", x.daysLeft < 0 ? "font-semibold text-edred" : x.daysLeft <= 3 ? "font-semibold text-gold" : "text-ink-subtle", className)}>{dueLabel(x)}</div>;
}

/** The three dates for a year. Finance and the CFO can change them. */
export default function Timeline({ actor, fy, sheets, verticals, deadline, today, emailOn }: { actor: Actor; fy: string; sheets: Sheet[]; verticals: Vertical[]; deadline?: Deadline; today: string; emailOn: boolean }) {
  const router = useRouter();
  const manage = actor.kind === "cfo" || actor.kind === "finance";
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ submit_by: "", head_by: "", cfo_by: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!deadline && !manage) return null;

  const all = actor.departments.length ? actor.departments : toSubmit(sheets, verticals);
  const st = (d: SheetId) => sheets.find((s) => s.department === d && s.fiscal_year === fy)?.status ?? "draft";
  const withHead = all.filter(headOf);
  const steps = [
    { key: "submit_by" as const, label: !actor.departments.length ? "Departments and verticals submit" : actor.departments.some(unitOf) ? "Business Head submits" : "Departments submit", done: all.filter((d) => !["draft", "returned"].includes(st(d))).length, of: all.length },
    { key: "head_by" as const, label: "Department heads approve", done: withHead.filter((d) => ["hod_approved", "approved"].includes(st(d))).length, of: withHead.length },
    { key: "cfo_by" as const, label: "CFO approves and freezes", done: all.filter((d) => st(d) === "approved").length, of: all.length },
  ].filter((s) => manage || s.of > 0);
  const late = deadline ? aopDue(sheets, deadline, today, all).filter((x) => x.daysLeft < 0).length : 0;

  async function save(v: { submit_by: string | null; head_by: string | null; cfo_by: string | null }) {
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/dept-costs/timeline", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fy, ...v }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) { setEdit(false); router.refresh(); } else setErr(j.error || "The dates were not saved. Please try again.");
    } catch { setErr("The dates were not saved. Please check your connection and try again."); }
    setBusy(false);
  }
  const btn = "rounded-lg px-3.5 py-2 text-[12.5px] font-semibold disabled:opacity-50";

  return (
    <Card><CardBody className="py-4">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="font-serif text-[17px] font-semibold text-ink">Timeline · {fy} AOP</h3>
        {late > 0 && <span className="pill pill-red">{late} overdue</span>}
        <div className="flex-1" />
        {manage && !edit && <button onClick={() => { setF({ submit_by: deadline?.submit_by ?? "", head_by: deadline?.head_by ?? "", cfo_by: deadline?.cfo_by ?? "" }); setErr(null); setEdit(true); }} className={cn(btn, deadline ? "border border-[var(--border)] bg-card text-ink-muted hover:text-navy" : "bg-navy text-white")}>{deadline ? "Edit dates" : "Set dates"}</button>}
      </div>

      {(deadline || edit) && (
        <div className={cn("mt-3 grid grid-cols-1 gap-3", steps.length === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3")}>
          {steps.map((s, i) => {
            const n = deadline ? Math.round((Date.parse(deadline[s.key]) - Date.parse(today)) / 86400e3) : 0;
            const done = s.done >= s.of;
            return (
              <div key={s.key} className={cn("border-t-2 pt-2.5", !deadline ? "border-[var(--border)]" : done ? "border-edgreen" : n < 0 ? "border-edred" : "border-navy")}>
                <div className="text-[12.5px] font-semibold text-ink">{i + 1}. {s.label}</div>
                {edit
                  ? <input type="date" aria-label={`${s.label} by`} value={f[s.key]} min={i === 0 ? undefined : f[steps[i - 1].key] || undefined} onChange={(e) => setF({ ...f, [s.key]: e.target.value })} className="mt-1.5 w-full rounded-md border border-[var(--border)] bg-card px-2.5 py-2 text-[13px] text-ink outline-none focus:border-navy" />
                  : <div className="mt-1 text-[15px] font-semibold text-ink">{dayLabel(deadline![s.key])}</div>}
                {!edit && <div className={cn("mt-0.5 text-[12.5px]", !done && n < 0 ? "font-semibold text-edred" : "text-ink-subtle")}>{s.done} of {s.of} done{done ? "" : `, ${n < 0 ? leftLabel(n).replace("late", "past the date") : leftLabel(n)}`}</div>}
              </div>
            );
          })}
        </div>
      )}

      {edit && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button disabled={busy || !f.submit_by || !f.head_by || !f.cfo_by} onClick={() => save(f)} className={cn(btn, "bg-navy text-white")}>{busy ? "Saving…" : "Save dates"}</button>
          <button disabled={busy} onClick={() => setEdit(false)} className={cn(btn, "text-ink-muted hover:text-navy")}>Cancel</button>
          {deadline && <button disabled={busy} onClick={async () => { if (await ask({ title: `Remove the ${fy} dates?`, text: "Reminders for this year will stop.", action: "Remove dates", danger: true })) save({ submit_by: null, head_by: null, cfo_by: null }); }} className={cn(btn, "text-edred hover:underline")}>Remove dates</button>}
        </div>
      )}
      {err && <p role="alert" className="mt-2 text-[12.5px] font-medium text-edred">{err}</p>}

      {manage && (
        <p className="mt-3 text-[12.5px] leading-relaxed text-ink-subtle">
          {deadline || edit ? "Reminders are sent to the responsible person 3 days before, 1 day before, on the due date, and while the cost is overdue. An overdue department is escalated to its head after 1 day, to Finance and the CFO after 3, and to the CEO and Owner after 5. Sales Team and Finance cost has no department head: it goes to the CFO after 1 day, and to the CEO and Owner after 3." : "No dates have been set for this year, so reminders are inactive."}
          {!emailOn && <b className="block text-gold">Reminder emails are not active. Dates and overdue costs are shown on screen only.</b>}
        </p>
      )}
    </CardBody></Card>
  );
}
