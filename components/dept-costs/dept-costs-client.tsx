"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import PageHeader from "@/components/ui/page-header";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { askToLeave } from "@/lib/ui/unsaved";
import { ALLOCATED_LABEL, DEPARTMENTS, headOf, isHidden, parseSheet, totals, type Actor, type DeptId, type Sheet, type Status, type StoredLine, type Vertical } from "@/lib/dept-costs/model";
import { headings, sumYear, thisYear, type Estimate } from "@/lib/dept-costs/one-sheet";
import CostSheet, { Increase } from "@/components/dept-costs/cost-sheet";
import LoadFile from "@/components/dept-costs/load-file";
import Timeline, { DueLine, type Dates } from "@/components/dept-costs/timeline";

export type Years = { current: string; next: string; actual: { fy: string; open: number; over: number }[] };
export const statusOf = (s: Status, d: DeptId, loaded?: boolean): { label: string; pill: string } => ({
  draft: { label: "Not submitted", pill: "pill-navy" },
  submitted: { label: `With ${headOf(d)} for approval`, pill: "pill-gold" },
  hod_approved: { label: "With CFO for approval", pill: "pill-gold" },
  returned: { label: "Returned for revision", pill: "pill-red" },
  approved: { label: loaded ? "Imported from Excel" : "Approved and frozen", pill: "pill-green" },
}[s]);

export default function DeptCostsClient({ title, subtitle, actor, years, lines, estimates, sheets, verticals, dates }: {
  title: string; subtitle: string; actor: Actor; years: Years; lines: StoredLine[]; estimates: Estimate[]; sheets: Sheet[]; verticals: Vertical[]; dates: Dates;
}) {
  const [dept, setDept] = useState<DeptId | null>(actor.department);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(false);

  // On a phone the strip scrolls sideways: keep the chosen department in view.
  const deptStrip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = deptStrip.current, on = el?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (el && on) el.scrollLeft += on.getBoundingClientRect().left - el.getBoundingClientRect().left - 16;
  }, [dept]);

  const leave = async (go: () => void) => {
    if (dirty && !(await askToLeave())) return;
    setDirty(false); go();
  };
  const cur = useCurrency();
  const depts = DEPARTMENTS.filter((d) => !actor.departments.length || actor.departments.includes(d.id));
  const { current, next } = years, over = years.actual.find((y) => y.fy === current)?.over ?? 0;
  /** This year of each department, and what it has entered for next year. */
  const by = useMemo(() => new Map(DEPARTMENTS.map((d) => {
    const own = lines.filter((l) => l.department === d.id);
    return [d.id as DeptId, { year: thisYear(own.filter((l) => l.fiscal_year === current), own.filter((l) => parseSheet(l.fiscal_year).month > 0 && parseSheet(l.fiscal_year).fy === current), over, estimates.filter((e) => e.department === d.id)), plan: own.filter((l) => l.fiscal_year === next) }];
  })), [lines, estimates, current, next, over]);
  const sheetOf = (d: DeptId) => sheets.find((s) => s.department === d && s.fiscal_year === next);
  const planOf = (d: DeptId | null) => totals(depts.filter((x) => !d || x.id === d).flatMap((x) => by.get(x.id)!.plan)).total;
  // The step this person decides: a department's head first, then the CFO.
  const mine: Status = actor.kind === "hod" ? "submitted" : "hod_approved", decides = actor.kind === "hod" || actor.kind === "cfo" || actor.kind === "finance";
  const waits = (d: DeptId) => decides && sheetOf(d)?.status === mine;
  const deadline = dates.deadlines.find((d) => d.fiscal_year === next);
  const due = (d: DeptId, cls: string) => <DueLine department={d} sheet={sheetOf(d)} deadline={deadline} today={dates.today} className={cls} />;
  const canLoad = (actor.kind === "cfo" || actor.kind === "finance") && !dept;
  const button = "px-3.5 py-2 rounded-lg border border-[var(--border)] bg-card text-[12.5px] font-semibold text-ink-muted hover:text-navy";

  return (
    <div className="space-y-4">
      <PageHeader
        title={title}
        subtitle={subtitle}
        right={
          <div className="flex flex-shrink-0 flex-wrap items-center justify-end gap-2">
            {canLoad && !loading && <button onClick={() => setLoading(true)} className={button}>Import from Excel</button>}
            <a href={`/api/export/dept-costs-xlsx${dept ? `?dept=${dept}` : ""}`} download className={button}>Download Excel</a>
          </div>
        }
      />
      {depts.length > 1 && (
          <div ref={deptStrip} role="group" aria-label="Department" className="flex max-w-full gap-0.5 overflow-x-auto overflow-y-hidden border-b border-[var(--border)]">
            {[{ id: null, label: "All departments" }, ...depts].map((d) => {
              const v = planOf(d.id as DeptId | null);
              return (
                <button key={d.id ?? "all"} aria-pressed={dept === d.id} onClick={() => dept !== d.id && leave(() => setDept(d.id as DeptId | null))}
                  className={cn("whitespace-nowrap rounded-t-lg border border-b-0 px-2.5 py-2 text-left transition", dept === d.id ? "border-[var(--border)] bg-card text-navy shadow-[inset_0_3px_0_var(--navy-3)]" : "border-transparent text-ink-muted hover:bg-bg-alt hover:text-navy")}>
                  <span className="block text-[13.5px] font-bold">{d.label}{d.id && waits(d.id) && <span className="ml-2 pill pill-gold">Review</span>}</span>
                  <span className="block text-[11.5px] text-ink-subtle">{v > 0 ? <span className="font-mono">{formatCurrencyLakhs(v, cur)}</span> : "AOP not entered"}</span>
                </button>
              );
            })}
          </div>
      )}

      {canLoad && loading && <LoadFile fy={current} onClose={() => setLoading(false)} />}

      {!dept ? (
        <>
          <Overview due={(d) => due(d, "mt-1")} actor={actor} depts={depts} waits={waits} years={years} by={by} sheetOf={sheetOf} verticals={verticals} open={(d) => leave(() => setDept(d))} />
          <Timeline actor={actor} fy={next} sheets={sheets} deadline={deadline} today={dates.today} emailOn={dates.emailOn} />
        </>
      ) : (
        <CostSheet key={`${dept}-${sheetOf(dept)?.status ?? "draft"}`} actor={actor} department={dept} current={current} fy={next} sheet={sheetOf(dept)} lines={by.get(dept)!.plan} year={by.get(dept)!.year}
          verticals={verticals} onDirty={setDirty} due={due(dept, "mt-1.5")} />
      )}
    </div>
  );
}

export function Notice({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return <div role="status" className={cn("rounded-lg border px-4 py-2.5 text-[13px] font-medium", ok ? "border-edgreen/40 bg-edgreen/[0.07] text-edgreen" : "border-edred/40 bg-edred/[0.07] text-edred")}>{children}</div>;
}

/** Every department this person looks after, in the columns of its sheet, and where the money lands. */
function Overview({ due, actor, depts, waits, years, by, sheetOf, verticals, open }: {
  due: (d: DeptId) => React.ReactNode; actor: Actor; depts: readonly (typeof DEPARTMENTS)[number][]; waits: (d: DeptId) => boolean; years: Years;
  by: Map<DeptId, { year: ReturnType<typeof thisYear>; plan: StoredLine[] }>; sheetOf: (d: DeptId) => Sheet | undefined; verticals: Vertical[]; open: (d: DeptId) => void;
}) {
  const cur = useCurrency();
  const C = (v: number) => formatCurrencyLakhs(v, cur);
  const rows = depts.map((d) => ({ d, ...by.get(d.id)!, was: sumYear(by.get(d.id)!.year.rows), plan: by.get(d.id)!.plan, sheet: sheetOf(d.id) }));
  const last = Math.max(0, ...rows.map((r) => r.year.last)), h = headings(years.current, years.next, last);
  const was = sumYear(rows.flatMap((r) => r.year.rows)), plan = totals(rows.flatMap((r) => r.plan)).total;
  const entered = rows.filter((r) => r.plan.length).length;

  // Where each cost goes: directly to one vertical, or to Mid Office and Support for allocation.
  const charged = useMemo(() => {
    const known = new Set(verticals.map((v) => v.id));
    const at = (list: { allocation: string; business_unit_id: string | null; v: number }[]) => list.reduce((m, l) => { const k = l.allocation !== "vertical" ? l.allocation : l.business_unit_id && known.has(l.business_unit_id) ? l.business_unit_id : ""; return m.set(k, (m.get(k) ?? 0) + l.v); }, new Map<string, number>());
    const all = depts.flatMap((d) => by.get(d.id)!.year.rows), next = depts.flatMap((d) => by.get(d.id)!.plan);
    const aop = at(all.map((r) => ({ ...r, v: r.aop ?? 0 }))), ytd = at(all.map((r) => ({ ...r, v: r.ytd }))), total = at(all.map((r) => ({ ...r, v: r.total }))), plan = at(next.map((l) => ({ ...l, v: l.amount_inr })));
    const row = (id: string, name: string) => ({ id, name, aop: aop.get(id) ?? 0, ytd: ytd.get(id) ?? 0, total: total.get(id) ?? 0, plan: plan.get(id) ?? 0 });
    return { direct: [...verticals.map((v) => row(v.id, v.name)).sort((a, b) => b.total - a.total), row("", "Not assigned to a vertical")].filter((r) => r.aop + r.ytd + r.plan > 0), shared: [row("mid", ALLOCATED_LABEL.mid), row("common", ALLOCATED_LABEL.common)] };
  }, [depts, by, verticals]);

  return (
    <div className="space-y-4">
      <Card><CardBody className="p-0 overflow-x-auto">
        <table className="fm-table fm-sheet" style={{ minWidth: 1120 }}>
          <thead><tr>
            <th className="pin">Department</th><th className="r aop">{h.aop}</th><th className="r">{h.ytd}</th><th className="r">{h.rest}</th><th className="r full">{h.total}</th>
            <th className="r plan">{h.next}</th><th className="r">{h.up}</th><th>{years.next} status</th><th />
          </tr></thead>
          <tbody>
            {rows.map(({ d, year, was: w, plan: p, sheet: s }) => {
              const st = statusOf(s?.status ?? "draft", d.id, s?.loaded), hide = !p.length && !!s && isHidden(actor, d.id, s.status), v = totals(p).total;
              return (
                <tr key={d.id}>
                  <td className="pin text-[13px] font-semibold text-ink">{d.label}{year.last < last && year.rows.length > 0 && <div className="text-[11px] font-medium text-gold">{year.last ? `Actual to ${headings(years.current, years.next, year.last).ytd.slice(4, -7)}` : "No actual recorded"}</div>}</td>
                  <td className="r aop text-ink">{C(w.aop)}</td><td className="r text-ink-muted">{C(w.ytd)}</td><td className="r text-ink-subtle">{C(w.rest)}</td><td className="r full font-semibold text-ink">{C(w.total)}</td>
                  <td className="r plan font-bold text-navy">{p.length ? C(v) : "—"}</td><td className="r">{p.length ? <Increase now={v} was={w.total} show={C} /> : <span className="text-ink-subtle">—</span>}</td>
                  <td>
                    <span className={cn("pill", st.pill)}>{p.length || s ? st.label : "Not started"}</span>
                    {hide && <div className="mt-1 text-[11.5px] text-ink-subtle">Displayed once the {headOf(d.id) ?? "department"} {headOf(d.id) ? "approves" : "submits"}</div>}
                    {s?.status === "submitted" && <div className="mt-1 text-[11.5px] text-ink-subtle">Submitted by {s.submitted_by_name}, {when(s.submitted_at)}</div>}
                    {s?.status === "hod_approved" && <div className="mt-1 text-[11.5px] text-ink-subtle">{s.hod_at ? `${headOf(d.id)} approved: ${s.hod_by_name}, ${when(s.hod_at)}` : `Submitted by ${s.submitted_by_name}, ${when(s.submitted_at)}`}</div>}
                    {due(d.id)}
                  </td>
                  <td className="text-right"><button onClick={() => open(d.id)} aria-label={`${waits(d.id) ? "Review" : "Open"} ${d.label}`} className={cn("px-3 py-1.5 rounded-lg text-[12px] font-semibold", waits(d.id) ? "bg-navy text-white" : "text-navy hover:underline")}>{waits(d.id) ? "Review" : "Open"}</button></td>
                </tr>
              );
            })}
          </tbody>
          <tfoot><tr>
            <td className="pin text-[13px] text-navy">Total</td><td className="r aop text-navy">{C(was.aop)}</td><td className="r">{C(was.ytd)}</td><td className="r">{C(was.rest)}</td><td className="r full text-navy">{C(was.total)}</td>
            <td className="r plan text-navy">{entered ? C(plan) : "—"}</td>
            <td className="r">{entered === rows.length && entered ? <Increase now={plan} was={was.total} show={C} /> : "—"}</td><td colSpan={2} className="text-[12px] font-medium text-ink-subtle">Includes {entered} of {rows.length} departments</td>
          </tr></tfoot>
        </table>
      </CardBody></Card>
      <p className="text-[12px] text-ink-subtle">{h.rest}: the department&apos;s own figure where entered, otherwise {last ? `estimated at each line's average monthly actual, ${h.notes.ytd}` : "the AOP until an actual is recorded"}. The increase compares {h.next} with {h.total}.</p>

      {actor.kind !== "hod" && <Card><CardBody className="p-0 overflow-x-auto">
        <div className="flex flex-wrap items-start gap-x-6 gap-y-2 px-5 py-3.5">
          <div className="min-w-[260px] flex-1">
            <h3 className="font-serif text-[16px] font-bold text-navy">Cost by vertical</h3>
            <p className="mt-0.5 text-[12.5px] text-ink-subtle">Direct cost goes to the vertical it is charged to. Mid Office and Support cost is shared between the verticals by the Allocation Rules. {h.next} is included in the P&amp;L on CFO approval.</p>
          </div>
          <a href="/allocation-rules" className="pt-0.5 text-[12.5px] font-semibold text-navy hover:underline">Open Allocation Rules</a>
          <a href="/cost-control" className="pt-0.5 text-[12.5px] font-semibold text-navy hover:underline">Open Cost Control</a>
        </div>
        <table className="fm-table fm-sheet">
          <thead><tr><th>Charged To</th><th className="r aop">{h.aop}</th><th className="r">{h.ytd}</th><th className="r full">{h.total}</th><th className="r plan">{h.next}</th></tr></thead>
          <tbody>{[...charged.direct, ...charged.shared].map((r) => <tr key={r.id || "none"}><td className="text-[13px] text-ink">{r.name}{charged.shared.includes(r) && <span className="block text-[11.5px] text-ink-subtle">Shared by the Allocation Rules</span>}</td><td className="r aop text-ink">{C(r.aop)}</td><td className="r text-ink-muted">{C(r.ytd)}</td><td className="r full font-semibold text-ink">{C(r.total)}</td><td className="r plan font-bold text-navy">{r.plan > 0 ? C(r.plan) : "—"}</td></tr>)}</tbody>
          <tfoot><tr><td className="text-[13px] text-navy">Total</td><td className="r aop text-navy">{C(was.aop)}</td><td className="r">{C(was.ytd)}</td><td className="r full text-navy">{C(was.total)}</td><td className="r plan text-navy">{plan > 0 ? C(plan) : "—"}</td></tr></tfoot>
        </table>
      </CardBody></Card>}
    </div>
  );
}

export const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "");
