"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { actualYears, DEPARTMENTS, headOf, parseSheet, type Actor, type DeptId, type Sheet } from "@/lib/dept-costs/model";
import { aopDue, dayLabel, dueLabel, dueOf, leftLabel, type Deadline, type Item, type MonthDays } from "@/lib/dept-costs/timeline";

export type Dates = { deadlines: Deadline[]; monthDays?: MonthDays; today: string; emailOn: boolean };

/** One line under a department's status: when its current step is due. */
export function DueLine({ department, sheet, deadline, today, className }: { department: DeptId; sheet?: Sheet; deadline?: Deadline; today: string; className?: string }) {
  const x = deadline ? dueOf(department, sheet, deadline, today) : null;
  if (!x) return null;
  return <div className={cn("text-[11.5px]", x.daysLeft < 0 ? "font-semibold text-edred" : x.daysLeft <= 3 ? "font-semibold text-gold" : "text-ink-subtle", className)}>{dueLabel(x)}</div>;
}

/** The same for actual months: one line per step still open. */
export function MonthsDue({ items, className }: { items: Item[]; className?: string }) {
  return <>{items.map((x) => <div key={x.fiscal_year + x.step} className={cn("text-[11.5px]", x.daysLeft < 0 ? "font-semibold text-edred" : x.daysLeft <= 3 ? "font-semibold text-gold" : "text-ink-subtle", className)}>{x.label.replace(" actual", "")}: {dueLabel(x).replace("Due", "due")}</div>)}</>;
}

/** The three dates for a year. Finance and the CFO can change them. */
export default function Timeline({ actor, fy, sheets, deadline, today, emailOn }: { actor: Actor; fy: string; sheets: Sheet[]; deadline?: Deadline; today: string; emailOn: boolean }) {
  const router = useRouter();
  const manage = actor.kind === "cfo" || actor.kind === "finance";
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ submit_by: "", head_by: "", cfo_by: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!deadline && !manage) return null;

  const all = DEPARTMENTS.filter((d) => !actor.departments.length || actor.departments.includes(d.id));
  const st = (d: DeptId) => sheets.find((s) => s.department === d && s.fiscal_year === fy)?.status ?? "draft";
  const withHead = all.filter((d) => headOf(d.id));
  const steps = [
    { key: "submit_by" as const, label: "Departments submit", done: all.filter((d) => !["draft", "returned"].includes(st(d.id))).length, of: all.length },
    { key: "head_by" as const, label: "Department heads approve", done: withHead.filter((d) => ["hod_approved", "approved"].includes(st(d.id))).length, of: withHead.length },
    { key: "cfo_by" as const, label: "CFO approves and freezes", done: all.filter((d) => st(d.id) === "approved").length, of: all.length },
  ];
  const late = deadline ? aopDue(sheets, deadline, today).filter((x) => x.daysLeft < 0 && all.some((d) => d.id === x.department)).length : 0;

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
        <h3 className="font-serif text-[16px] font-bold text-navy">Timeline · {fy} AOP</h3>
        {late > 0 && <span className="pill pill-red">{late} overdue</span>}
        <div className="flex-1" />
        {manage && !edit && <button onClick={() => { setF({ submit_by: deadline?.submit_by ?? "", head_by: deadline?.head_by ?? "", cfo_by: deadline?.cfo_by ?? "" }); setErr(null); setEdit(true); }} className={cn(btn, deadline ? "border border-[var(--border)] bg-card text-ink-muted hover:text-navy" : "bg-navy text-white")}>{deadline ? "Edit dates" : "Set dates"}</button>}
      </div>

      {(deadline || edit) && (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {steps.map((s, i) => {
            const n = deadline ? Math.round((Date.parse(deadline[s.key]) - Date.parse(today)) / 86400e3) : 0;
            const done = s.done >= s.of;
            return (
              <div key={s.key} className={cn("border-t-2 pt-2.5", !deadline ? "border-[var(--border)]" : done ? "border-edgreen" : n < 0 ? "border-edred" : "border-navy")}>
                <div className="text-[12.5px] font-semibold text-ink">{i + 1}. {s.label}</div>
                {edit
                  ? <input type="date" aria-label={`${s.label} by`} value={f[s.key]} min={i === 0 ? undefined : f[steps[i - 1].key] || undefined} onChange={(e) => setF({ ...f, [s.key]: e.target.value })} className="mt-1.5 w-full rounded-md border border-[var(--border)] bg-card px-2.5 py-2 text-[13px] text-ink outline-none focus:border-navy" />
                  : <div className="mt-1 text-[15px] font-bold text-navy">{dayLabel(deadline![s.key])}</div>}
                {!edit && <div className={cn("mt-0.5 text-[12px]", !done && n < 0 ? "font-semibold text-edred" : "text-ink-subtle")}>{s.done} of {s.of} done{done ? "" : `, ${n < 0 ? leftLabel(n).replace("late", "past the date") : leftLabel(n)}`}</div>}
              </div>
            );
          })}
        </div>
      )}

      {edit && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button disabled={busy || !f.submit_by || !f.head_by || !f.cfo_by} onClick={() => save(f)} className={cn(btn, "bg-navy text-white")}>{busy ? "Saving…" : "Save dates"}</button>
          <button disabled={busy} onClick={() => setEdit(false)} className={cn(btn, "text-ink-muted hover:text-navy")}>Cancel</button>
          {deadline && <button disabled={busy} onClick={() => confirm(`Remove the ${fy} dates? Reminders for this year will stop.`) && save({ submit_by: null, head_by: null, cfo_by: null })} className={cn(btn, "text-edred hover:underline")}>Remove dates</button>}
        </div>
      )}
      {err && <p role="alert" className="mt-2 text-[12.5px] font-medium text-edred">{err}</p>}

      {manage && (
        <p className="mt-3 text-[12px] leading-relaxed text-ink-subtle">
          {deadline || edit ? "Reminders are sent to the responsible person 3 days before, 1 day before, on the due date, and while the cost is overdue. An overdue department is escalated to its head after 1 day, to Finance and the CFO after 3, and to the CEO and Owner after 5." : "No dates have been set for this year, so reminders are inactive."}
          {!emailOn && <b className="block text-gold">Reminder emails are not active. Dates and overdue costs are shown on screen only.</b>}
        </p>
      )}
    </CardBody></Card>
  );
}

const nth = (n: number) => `${n}${n > 3 && n < 21 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
/** Actual cost is due on the same three days after every month ends. */
export function MonthTimeline({ actor, sheets, days, items, today, emailOn }: { actor: Actor; sheets: Sheet[]; days?: MonthDays; items: Item[]; today: string; emailOn: boolean }) {
  const router = useRouter();
  const manage = actor.kind === "cfo" || actor.kind === "finance";
  const [edit, setEdit] = useState(false);
  const [f, setF] = useState({ submit_day: 5, head_day: 8, cfo_day: 10 });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!days && !manage) return null;

  const all = DEPARTMENTS.filter((d) => !actor.departments.length || actor.departments.includes(d.id)), withHead = all.filter((d) => headOf(d.id));
  const over = actualYears(today).reduce((n, y) => n + y.over, 0);
  const count = (ds: readonly { id: DeptId }[], ok: string[]) => sheets.filter((s) => { const k = parseSheet(s.fiscal_year), y = actualYears(today).find((a) => a.fy === k.fy); return k.month > 0 && !!y && k.month <= y.over && ds.some((d) => d.id === s.department) && ok.includes(s.status); }).length;
  const steps = [
    { key: "submit_day" as const, label: "Departments submit", done: count(all, ["submitted", "hod_approved", "approved"]), of: all.length * over },
    { key: "head_day" as const, label: "Department heads approve", done: count(withHead, ["hod_approved", "approved"]), of: withHead.length * over },
    { key: "cfo_day" as const, label: "CFO approves and freezes", done: count(all, ["approved"]), of: all.length * over },
  ];
  const late = items.filter((x) => x.daysLeft < 0).length;
  async function save(v: { submit_day: number | null; head_day: number | null; cfo_day: number | null }) {
    setBusy(true); setErr(null);
    try {
      const r = await fetch("/api/dept-costs/timeline", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(v) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) { setEdit(false); router.refresh(); } else setErr(j.error || "The dates were not saved. Please try again.");
    } catch { setErr("The dates were not saved. Please check your connection and try again."); }
    setBusy(false);
  }
  const btn = "rounded-lg px-3.5 py-2 text-[12.5px] font-semibold disabled:opacity-50";
  return (
    <Card><CardBody className="py-4">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="font-serif text-[16px] font-bold text-navy">Timeline · every month</h3>
        {late > 0 && <span className="pill pill-red">{late} overdue</span>}
        <div className="flex-1" />
        {manage && !edit && <button onClick={() => { if (days) setF({ submit_day: days.submit_day, head_day: days.head_day, cfo_day: days.cfo_day }); setErr(null); setEdit(true); }} className={cn(btn, days ? "border border-[var(--border)] bg-card text-ink-muted hover:text-navy" : "bg-navy text-white")}>{days ? "Edit days" : "Set days"}</button>}
      </div>
      {(days || edit) && (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          {steps.map((s, i) => (
            <div key={s.key} className={cn("border-t-2 pt-2.5", s.of > 0 && s.done >= s.of ? "border-edgreen" : "border-navy")}>
              <div className="text-[12.5px] font-semibold text-ink">{i + 1}. {s.label}</div>
              {edit
                ? <select aria-label={`${s.label} by`} value={f[s.key]} onChange={(e) => setF({ ...f, [s.key]: Number(e.target.value) })} className="mt-1.5 w-full rounded-md border border-[var(--border)] bg-card px-2.5 py-2 text-[13px] text-ink outline-none focus:border-navy">{Array.from({ length: 28 }, (_, n) => <option key={n} value={n + 1}>{nth(n + 1)} of the next month</option>)}</select>
                : <div className="mt-1 text-[15px] font-bold text-navy">{nth(days![s.key])} of the next month</div>}
              {!edit && <div className="mt-0.5 text-[12px] text-ink-subtle">{s.done} of {s.of} completed to date</div>}
            </div>
          ))}
        </div>
      )}
      {edit && (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button disabled={busy} onClick={() => save(f)} className={cn(btn, "bg-navy text-white")}>{busy ? "Saving…" : "Save days"}</button>
          <button disabled={busy} onClick={() => setEdit(false)} className={cn(btn, "text-ink-muted hover:text-navy")}>Cancel</button>
          {days && <button disabled={busy} onClick={() => confirm("Remove the monthly days? Reminders for actual cost will stop.") && save({ submit_day: null, head_day: null, cfo_day: null })} className={cn(btn, "text-edred hover:underline")}>Remove days</button>}
        </div>
      )}
      {err && <p role="alert" className="mt-2 text-[12.5px] font-medium text-edred">{err}</p>}
      {manage && (
        <p className="mt-3 text-[12px] leading-relaxed text-ink-subtle">
          {days || edit ? "Reminders and escalation work as for the AOP, with one line per department for all its open months. Months that ended before you first set the days are counted from that date." : "No dates have been set, so reminders for actual cost are inactive."}
          {!emailOn && <b className="block text-gold">Reminder emails are not active. Dates and overdue costs are shown on screen only.</b>}
        </p>
      )}
    </CardBody></Card>
  );
}
