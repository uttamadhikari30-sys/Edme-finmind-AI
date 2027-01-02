"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import PageHeader from "@/components/ui/page-header";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { askToLeave } from "@/lib/ui/unsaved";
import { ALLOCATED_LABEL, bookYears, canEnter, DEPARTMENTS, enteredHere, headOf, isHidden, monthLabel, opensWhen, parseSheet, partLabel, seesMonths, sheetKey, sheetLabel, totals, unitOf, uploadFrom, type Actor, type Book, type DeptId, type Sheet, type SheetId, type Status, type StoredLine, type Vertical } from "@/lib/dept-costs/model";
import { headings, sumYear, type Added, type Estimate, type Renamed } from "@/lib/dept-costs/one-sheet";
import { openSheets, type Sheets } from "@/lib/dept-costs/sheets";
import type { Was } from "@/lib/dept-costs/review";
import { dueOf } from "@/lib/dept-costs/timeline";
import { statesOf } from "@/lib/dept-costs/month-edit";
import type { Freeze, Ledger } from "@/lib/dept-costs/server";
import Pick from "@/components/ui/pick";
import ActualAhead from "@/components/dept-costs/actual-ahead";
import ActualUpload from "@/components/dept-costs/actual-upload";
import BookChoice from "@/components/dept-costs/book-choice";
import YearSheet from "@/components/dept-costs/year-sheet";
import CostSheet, { Increase } from "@/components/dept-costs/cost-sheet";
import MonthSheet, { MonthOverview } from "@/components/dept-costs/month-sheet";
import LoadFile from "@/components/dept-costs/load-file";
import Timeline, { DueLine, type Dates } from "@/components/dept-costs/timeline";
import SharedBy from "@/components/allocation/shared-by";
import type { PageRules } from "@/lib/allocation/model";

export type Years = { current: string; next: string; /** The year we are in: `next` once an AOP that is not approved yet has begun. */ running: string; actual: { fy: string; open: number; over: number }[] };
export const statusOf = (s: Status, d: SheetId, loaded?: boolean): { label: string; pill: string } => ({
  draft: { label: "Not submitted", pill: "pill-navy" },
  submitted: { label: `With ${headOf(d)} for approval`, pill: "pill-gold" },
  hod_approved: { label: "With CFO for approval", pill: "pill-gold" },
  returned: { label: "Returned for revision", pill: "pill-red" },
  approved: { label: loaded ? "Imported from Excel" : "Approved and frozen", pill: "pill-green" },
}[s]);

export default function DeptCostsClient({ title, subtitle, start, actor, years, lines, estimates, names, added, freezes, ledger, submitted, sheets, verticals, headless, heads, salesLast, dates, rules }: {
  title: string; subtitle: string; /** What the address asks for: ?view=actual&year=2027. */ start?: { view?: string; year?: string }; actor: Actor; years: Years; lines: StoredLine[]; estimates: Estimate[]; /** Changed this year: vendor names, and expenses added. */ names: Renamed[]; added: Added[];
  freezes: Freeze[]; /** For Finance only. */ ledger?: Ledger; /** Next year's AOP of each sheet as it was submitted. */ submitted: Record<string, Was[]>; sheets: Sheet[]; verticals: Vertical[]; /** Verticals without a Business Head login. */ headless: string[]; /** Department heads with one, see submitsTo(). */ heads: string[]; /** See openSheets(). */ salesLast: number; dates: Dates; /** What common cost is shared by. Not for a department. */ rules?: PageRules | null;
}) {
  const [dept, setDept] = useState<SheetId | null>(actor.department);
  /** The Sales Team has a sheet for each vertical: the one that is open. */
  const [part, setPart] = useState<SheetId | null>(null);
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
  const { current, next } = years, company = !actor.departments.length;
  const depts = useMemo((): Tab[] => (company ? [...DEPARTMENTS] : actor.departments.map((id) => ({ id, label: sheetLabel(id, verticals) }))), [company, actor.departments, verticals]);
  /** This year of each sheet, and what was entered in it for next year. */
  const book = useMemo(() => openSheets({ lines, estimates, names, added, sheets, verticals, years, salesLast }), [lines, estimates, names, added, sheets, verticals, years, salesLast]);
  const team = company && dept === "sales", open = team ? part : dept;
  const go = (to: SheetId | null) => { setDept(to); setPart(null); };

  // Finance, the CFO and the Owner choose between AOP and actual, and the year of each. Everyone else has next year's AOP.
  const canSeeMonths = seesMonths(actor), offered = useMemo(() => bookYears(dates.today, next), [dates.today, next]), asked: Book = canSeeMonths && start?.view === "actual" ? "actual" : "aop";
  const [shows, setShows] = useState<Book>(asked);
  const [yearOf, setYearOf] = useState<Record<Book, string>>(() => ({ aop: next, actual: years.running, ...(canSeeMonths && Object.fromEntries(offered[asked].filter((y) => y.slice(3, 7) === start?.year).map((y) => [asked, y]))) }));
  const ofYear = yearOf[shows], monthly = shows === "actual", planning = !monthly && ofYear === next;
  const months = useMemo(() => {
    const n = years.actual.find((y) => y.fy === ofYear)?.over ?? 0, list = Array.from({ length: n }, (_, i) => i + 1);
    const rows = new Map(DEPARTMENTS.map((d) => [d.id as DeptId, planning ? [] : book.rows(d.id, ofYear)]));
    return { list, rows, state: statesOf(ofYear, n, freezes, ledger?.closed), inPl: list.filter((m) => freezes.some((f) => f.fiscal_year === sheetKey(ofYear, m))) };
  }, [years, ofYear, planning, book, freezes, ledger]);
  const ahead = monthly && !months.list.length, file = useRef<HTMLInputElement>(null), [sent, setSent] = useState<File | null>(null);
  const versions = (d: DeptId) => Object.fromEntries(months.list.map((m) => [m, sheets.find((s) => s.department === d && s.fiscal_year === sheetKey(ofYear, m))?.version ?? 0]));
  const chosen = (d: SheetId | null) => depts.filter((x) => !d || x.id === d);
  const inYear = (d: SheetId | null) => chosen(d).reduce((t, x) => t + months.rows.get(x.id as DeptId)!.reduce((s, r) => s + (monthly ? r.ytd : r.aop ?? 0), 0), 0);
  const sheetOf = (d: SheetId) => sheets.find((s) => s.department === d && s.fiscal_year === next);
  const planOf = (d: SheetId | null) => totals(chosen(d).flatMap((x) => book.of(x.id)).flatMap((id) => book.sheet(id).plan)).total;
  // The step this person decides: a department's head first, then the CFO.
  const mine: Status = actor.kind === "hod" ? "submitted" : "hod_approved", decides = actor.kind === "hod" || actor.kind === "cfo" || actor.kind === "finance";
  const waits = (ids: SheetId[]) => decides && ids.some((d) => sheetOf(d)?.status === mine);
  const deadline = dates.deadlines.find((d) => d.fiscal_year === next);
  /** When the current step is due; of several sheets, the one that is due first. */
  const due = (ids: SheetId[], cls: string) => <DueLine at={deadline && ids.flatMap((d) => dueOf(d, sheetOf(d), deadline, dates.today) ?? []).sort((a, b) => a.daysLeft - b.daysLeft)[0]} className={cls} />;
  const rows: Row[] = team
    ? book.of("sales").map((id) => ({ id, label: partLabel(id, verticals), note: !unitOf(id) ? "Entered by Finance" : headless.includes(unitOf(id)!) ? "No Business Head login yet" : undefined, ids: [id] }))
    : depts.map((d) => ({ ...d, ids: book.of(d.id) }));
  const canLoad = (actor.kind === "cfo" || actor.kind === "finance") && !dept && !monthly;
  const button = "px-3.5 py-2 rounded-lg border border-[var(--border)] bg-card text-[12.5px] font-semibold text-ink-muted hover:text-navy disabled:opacity-50";

  return (
    <div className="space-y-4">
      <PageHeader
        title={title}
        subtitle={monthly ? "The actual of a month is uploaded once the month has ended. A frozen month is in the month-wise P&L of every vertical" : subtitle}
        right={
          <div className="flex max-w-full flex-shrink-0 flex-wrap items-center gap-2 sm:justify-end">
            {canSeeMonths && <BookChoice years={offered} book={shows} fy={ofYear} onBook={(b) => leave(() => { setShows(b); setSent(null); setLoading(false); })} onYear={(fy) => leave(() => { setYearOf((y) => ({ ...y, [shows]: fy })); setSent(null); })} />}
            {canLoad && !loading && <button onClick={() => setLoading(true)} className={button}>Import from Excel</button>}
            {!monthly ? <a href={`/api/export/dept-costs-xlsx${open ? `?sheet=${encodeURIComponent(open)}` : dept ? `?dept=${encodeURIComponent(dept)}` : ""}`} download className={button}>Download Excel</a> : (
              <>
                <a href={`/api/dept-costs/actual?year=${ofYear.slice(3, 7)}${dept && !ahead ? `&dept=${encodeURIComponent(dept)}` : ""}`} download className={button}>Download Template</a>
                <button disabled={ahead} title={ahead ? `${monthLabel(ofYear, 1)} can be uploaded from ${uploadFrom(ofYear, 1)}` : undefined} onClick={() => leave(() => file.current?.click())} className={button}>Upload Actual</button>
                <input ref={file} type="file" accept=".xlsx" hidden aria-label="File of the actual" onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ""; if (x) setSent(x); }} />
              </>
            )}
          </div>
        }
      />
      {depts.length > 1 && !ahead && (
          <div ref={deptStrip} role="group" aria-label="Department" className="flex max-w-full gap-0.5 overflow-x-auto overflow-y-hidden border-b border-[var(--border)]">
            {[{ id: null, label: depts.some((d) => unitOf(d.id)) ? "All verticals" : "All departments" }, ...depts].map((d) => {
              const v = planning ? planOf(d.id) : inYear(d.id);
              return (
                <button key={d.id ?? "all"} aria-pressed={dept === d.id} onClick={() => (dept !== d.id || part) && leave(() => go(d.id))}
                  className={cn("whitespace-nowrap rounded-t-lg border border-b-0 px-2.5 py-2 text-left transition", dept === d.id ? "border-[var(--border)] bg-card text-navy shadow-[inset_0_3px_0_var(--navy-3)]" : "border-transparent text-ink-muted hover:bg-bg-alt hover:text-navy")}>
                  <span className="block text-[13.5px] font-bold">{d.label}{planning && d.id && waits(book.of(d.id)) && <span className="ml-2 pill pill-gold">Review</span>}</span>
                  <span className="block text-[12px] text-ink-subtle">{v > 0 ? <span className="font-mono">{formatCurrencyLakhs(v, cur)}</span> : monthly ? "No actual" : "AOP not entered"}</span>
                </button>
              );
            })}
          </div>
      )}

      {rules && <SharedBy part="other" book={shows} fy={ofYear} today={dates.today} rules={rules} label={{ mid: ALLOCATED_LABEL.mid, support: ALLOCATED_LABEL.common }} />}

      {canLoad && loading && <LoadFile fy={years.running} own={enteredHere(sheets, lines, years.running)} onClose={() => setLoading(false)} />}

      {sent && monthly && !ahead && <ActualUpload fy={ofYear} file={sent} another={() => file.current?.click()} onClose={() => setSent(null)} />}

      {ahead ? <ActualAhead fy={ofYear} holds="It starts with the vendors and expenses of the year, each with the vertical it is charged to." /> : monthly ? (!dept
        ? <MonthOverview actor={actor} fy={ofYear} months={months.list} state={months.state} freezes={freezes} depts={DEPARTMENTS} by={months.rows} ledger={ledger?.cost[ofYear] ?? []} open={go} />
        : <MonthSheet key={`${dept}-${ofYear}`} department={dept as DeptId} fy={ofYear} months={months.list} state={months.state} inPl={months.inPl} rows={months.rows.get(dept as DeptId)!} versions={versions(dept as DeptId)} verticals={verticals} onDirty={setDirty} />
      ) : !planning ? <YearSheet key={`${dept}-${ofYear}`} fy={ofYear} department={dept as DeptId | null} by={months.rows} verticals={verticals} open={go} /> : !open ? (
        <>
          <Overview due={(ids) => due(ids, "mt-1")} actor={actor} rows={rows} of={team ? "team" : company ? "company" : "own"} waits={waits} years={years} book={book} sheetOf={sheetOf} verticals={verticals} open={(d) => leave(() => (team ? setPart(d) : go(d)))} />
          {!team && <Timeline actor={actor} fy={next} sheets={sheets} verticals={verticals} deadline={deadline} today={dates.today} emailOn={dates.emailOn} />}
        </>
      ) : (
        <>
          {team && <button type="button" onClick={() => leave(() => setPart(null))} className="text-[12.5px] font-semibold text-navy hover:underline">Back to all verticals</button>}
          <CostSheet key={`${open}-${sheetOf(open)?.status ?? "draft"}`} actor={actor} department={open} current={current} closed={next === years.running} fy={next} sheet={sheetOf(open)} thisSheet={sheets.find((s) => s.department === open && s.fiscal_year === current)} lines={book.sheet(open).plan} submitted={submitted[open]} year={book.sheet(open).year}
            stored={book.sheet(open).stored} frozen={freezes.map((f) => parseSheet(f.fiscal_year)).filter((f) => f.fy === current).map((f) => f.month)} verticals={verticals} heads={heads} onDirty={setDirty} due={due([open], "mt-1.5")} />
        </>
      )}
    </div>
  );
}

export function Notice({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return <div role="status" className={cn("rounded-lg border px-4 py-2.5 text-[13px] font-medium", ok ? "border-edgreen/40 bg-edgreen/[0.07] text-edgreen" : "border-edred/40 bg-edred/[0.07] text-edred")}>{children}</div>;
}

type Tab = { id: SheetId; label: string };
/** A line of the overview: one sheet, or for the Sales Team the sheets of all verticals together. */
type Row = Tab & { note?: string; ids: SheetId[] };

/** Where several sheets stand together. */
function standing(all: Status[], d: SheetId): { label: string; pill: string; note?: string } {
  const n = (...s: Status[]) => all.filter((x) => s.includes(x)).length, done = n("hod_approved", "approved", "submitted");
  if (new Set(all).size === 1) return statusOf(all[0], d);
  return {
    label: done ? `${done} of ${all.length} submitted` : "Not submitted", pill: n("returned") ? "pill-red" : done ? "pill-gold" : "pill-navy",
    note: [n("approved") && `${n("approved")} approved`, n("hod_approved") && `${n("hod_approved")} with the CFO`, n("returned") && `${n("returned")} returned for revision`].filter(Boolean).join(", ") || undefined,
  };
}

/** Every department this person looks after, or every vertical of the Sales Team, in the columns of its sheet; and where the money lands. */
function Overview({ due, actor, rows: list, of, waits, years, book, sheetOf, verticals, open }: {
  due: (ids: SheetId[]) => React.ReactNode; actor: Actor; rows: Row[]; of: "company" | "team" | "own"; waits: (ids: SheetId[]) => boolean; years: Years;
  book: Sheets; sheetOf: (d: SheetId) => Sheet | undefined; verticals: Vertical[]; open: (d: SheetId) => void;
}) {
  const cur = useCurrency();
  const C = (v: number) => formatCurrencyLakhs(v, cur);
  const rows = list.map((d) => {
    const all = d.ids.map((id) => book.sheet(id)), year = all.flatMap((s) => s.year.rows), plan = all.flatMap((s) => s.plan);
    return { d, year, last: Math.max(0, ...all.map((s) => s.year.last)), was: sumYear(year), plan, have: all.filter((s) => s.plan.length).length, /** Every sheet with cost this year has next year's AOP too, so the two can be compared. */ full: plan.length > 0 && (all.length === 1 || all.every((s) => s.plan.length > 0 || !s.year.rows.length)) };
  });
  const last = Math.max(0, ...rows.map((r) => r.last)), h = headings(years.current, years.next, last), byUnit = of === "team" || list.some((d) => unitOf(d.id));
  const was = sumYear(rows.flatMap((r) => r.year)), plan = totals(rows.flatMap((r) => r.plan)).total;
  const entered = rows.filter((r) => r.plan.length).length, part = rows.find((r) => r.plan.length && !r.full);
  /** Verticals that are not listed yet: whoever enters for all of them can start one. */
  const others = of === "team" && canEnter(actor, "sales") ? verticals.filter((v) => !list.some((d) => d.id === `sales:${v.id}`)) : [];

  // Where each cost goes: directly to one vertical, or to Mid Office and Support for allocation.
  const charged = useMemo(() => {
    const known = new Set(verticals.map((v) => v.id));
    const at = (list: { allocation: string; business_unit_id: string | null; v: number }[]) => list.reduce((m, l) => { const k = l.allocation !== "vertical" ? l.allocation : l.business_unit_id && known.has(l.business_unit_id) ? l.business_unit_id : ""; return m.set(k, (m.get(k) ?? 0) + l.v); }, new Map<string, number>());
    const sheets = list.flatMap((d) => d.ids).map((id) => book.sheet(id)), all = sheets.flatMap((s) => s.year.rows), next = sheets.flatMap((s) => s.plan);
    const aop = at(all.map((r) => ({ ...r, v: r.aop ?? 0 }))), ytd = at(all.map((r) => ({ ...r, v: r.ytd }))), total = at(all.map((r) => ({ ...r, v: r.total }))), plan = at(next.map((l) => ({ ...l, v: l.amount_inr })));
    const row = (id: string, name: string) => ({ id, name, aop: aop.get(id) ?? 0, ytd: ytd.get(id) ?? 0, total: total.get(id) ?? 0, plan: plan.get(id) ?? 0 });
    return { direct: [...verticals.map((v) => row(v.id, v.name)).sort((a, b) => b.total - a.total), row("", "Not assigned to a vertical")].filter((r) => r.aop + r.ytd + r.plan > 0), shared: [row("mid", ALLOCATED_LABEL.mid), row("common", ALLOCATED_LABEL.common)] };
  }, [list, book, verticals]);

  return (
    <div className="space-y-4">
      <Card><CardBody className="p-0 overflow-x-auto">
        {of === "team" && <div className="flex flex-wrap items-start gap-x-6 gap-y-2 px-5 py-3.5">
          <div className="min-w-[260px] flex-1">
            <h3 className="font-serif text-[17px] font-semibold text-ink">Sales Team by vertical</h3>
            <p className="mt-0.5 text-[12.5px] text-ink-subtle">Each Business Head enters the Sales Team cost of their own vertical; Finance, the CFO and the Owner can enter it as well, and what belongs to no single vertical, Mid Office and Support. A vertical is listed once it has Sales Team cost in either year.</p>
          </div>
          {others.length > 0 && <Pick label="Enter the Sales Team cost of another vertical" value="" onChange={(id) => id && open(id as SheetId)}><option value="">Enter for another vertical</option>{others.map((v) => <option key={v.id} value={`sales:${v.id}`}>{v.name}</option>)}</Pick>}
        </div>}
        <table className="fm-table fm-sheet" style={{ minWidth: 1120 }}>
          <thead><tr>
            <th className="pin">{byUnit ? "Vertical" : "Department"}</th><th className="r aop">{h.aop}</th><th className="r">{h.ytd}</th><th className="r">{h.rest}</th><th className="r full">{h.total}</th>
            <th className="r plan">{h.next}</th><th className="r">{h.up}</th><th>{years.next} status</th><th />
          </tr></thead>
          <tbody>
            {rows.map(({ d, year, last: to, was: w, plan: p, have, full }) => {
              const one = d.ids.length === 1, s = one ? sheetOf(d.ids[0]) : undefined, st = one ? { ...statusOf(s?.status ?? "draft", d.id, s?.loaded), note: undefined } : standing(d.ids.map((id) => sheetOf(id)?.status ?? "draft"), d.id);
              const hide = !p.length && !!s && isHidden(actor, s.status), v = totals(p).total, review = waits(d.ids), head = headOf(d.id);
              // Next year's AOP can be entered on this sheet; the Sales Team opens its verticals first.
              const fill = one && (of !== "company" || d.id !== "sales") && canEnter(actor, d.id) && (!s || s.status === "draft" || s.status === "returned"), act = review ? "Review" : fill ? "Enter AOP" : "Open";
              return (
                <tr key={d.id}>
                  <td className="pin text-[13px] font-semibold text-ink">{d.label}{d.note && <div className={cn("text-[12px] font-medium", d.note.startsWith("No ") ? "text-gold" : "text-ink-subtle")}>{d.note}</div>}{to < last && year.length > 0 && <div className="text-[12px] font-medium text-gold">{to ? `Actual to ${headings(years.current, years.next, to).ytd.slice(4, -7)}` : "No actual recorded"}</div>}</td>
                  <td className="r aop text-ink">{C(w.aop)}</td><td className="r text-ink-muted">{C(w.ytd)}</td><td className="r text-ink-subtle">{C(w.rest)}</td><td className="r full font-semibold text-ink">{C(w.total)}</td>
                  <td className="r plan font-semibold text-ink">{p.length ? C(v) : "—"}{p.length > 0 && !full && <div className="text-[12px] font-medium text-ink-subtle">{have} of {d.ids.length} sheets</div>}</td><td className="r">{full ? <Increase now={v} was={w.total} show={C} /> : <span className="text-ink-subtle">—</span>}</td>
                  <td>
                    <span className={cn("pill", st.pill)}>{p.length || d.ids.some(sheetOf) ? st.label : "Not started"}</span>
                    {st.note && <div className="mt-1 text-[12px] text-ink-subtle">{st.note}</div>}
                    {hide && <div className="mt-1 text-[12px] text-ink-subtle">Displayed once {opensWhen(d.id)}</div>}
                    {s?.status === "submitted" && <div className="mt-1 text-[12px] text-ink-subtle">Submitted by {s.submitted_by_name}, {when(s.submitted_at)}</div>}
                    {s?.status === "hod_approved" && <div className="mt-1 text-[12px] text-ink-subtle">{head && s.hod_at ? `${head} approved: ${s.hod_by_name}, ${when(s.hod_at)}` : `Submitted by ${s.submitted_by_name}, ${when(s.submitted_at)}`}</div>}
                    {s?.edited_at && !hide && <div className="mt-1 text-[12px] text-ink-subtle">Changed during review by {s.edited_by_name}, {when(s.edited_at)}</div>}
                    {due(d.ids)}
                  </td>
                  <td className="text-right"><button onClick={() => open(d.id)} aria-label={`${act}, ${d.label}`} className={cn("whitespace-nowrap rounded-lg border px-3 py-1.5 text-[12.5px] font-semibold", review ? "border-navy bg-navy text-white" : fill ? "border-[var(--border)] text-navy hover:border-navy" : "border-transparent text-navy hover:underline")}>{act}</button></td>
                </tr>
              );
            })}
          </tbody>
          <tfoot><tr>
            <td className="pin text-[13px] text-ink">Total</td><td className="r aop">{C(was.aop)}</td><td className="r">{C(was.ytd)}</td><td className="r">{C(was.rest)}</td><td className="r full">{C(was.total)}</td>
            <td className="r plan">{entered ? C(plan) : "—"}</td>
            <td className="r">{entered === rows.length && !part ? <Increase now={plan} was={was.total} show={C} /> : "—"}</td><td colSpan={2} className="text-[12.5px] font-medium text-ink-subtle">Includes {entered} of {rows.length} {of === "team" ? "sheets" : byUnit ? "verticals" : "departments"}{part && `, ${part.d.label} in part`}</td>
          </tr></tfoot>
        </table>
      </CardBody></Card>
      <p className="text-[12.5px] text-ink-subtle">{h.rest}: the {byUnit ? "Business Head" : "department"}&apos;s own figure where entered, otherwise {last ? `estimated at each line's average monthly actual, ${h.notes.ytd}` : "the AOP until an actual is recorded"}. The increase compares {h.next} with {h.total}.</p>

      {of === "company" && <Card><CardBody className="p-0 overflow-x-auto">
        <div className="flex flex-wrap items-start gap-x-6 gap-y-2 px-5 py-3.5">
          <div className="min-w-[260px] flex-1">
            <h3 className="font-serif text-[17px] font-semibold text-ink">Cost by vertical</h3>
            <p className="mt-0.5 text-[12.5px] text-ink-subtle">Direct cost goes to the vertical it is charged to. Mid Office and Support cost is shared between the verticals by the Allocation Rules. {h.next} is included in the P&amp;L on CFO approval.</p>
          </div>
          <a href="/rule-engine/allocation" className="pt-0.5 text-[12.5px] font-semibold text-navy hover:underline">Open Allocation Rules</a>
          <a href="/cost-control" className="pt-0.5 text-[12.5px] font-semibold text-navy hover:underline">Open Cost Control</a>
        </div>
        <table className="fm-table fm-sheet">
          <thead><tr><th>Charged To</th><th className="r aop">{h.aop}</th><th className="r">{h.ytd}</th><th className="r full">{h.total}</th><th className="r plan">{h.next}</th></tr></thead>
          <tbody>{[...charged.direct, ...charged.shared].map((r) => <tr key={r.id || "none"}><td className="text-[13px] text-ink">{r.name}{charged.shared.includes(r) && <span className="block text-[12px] text-ink-subtle">Shared by the Allocation Rules</span>}</td><td className="r aop text-ink">{C(r.aop)}</td><td className="r text-ink-muted">{C(r.ytd)}</td><td className="r full font-semibold text-ink">{C(r.total)}</td><td className="r plan font-semibold text-ink">{r.plan > 0 ? C(r.plan) : "—"}</td></tr>)}</tbody>
          <tfoot><tr><td className="text-[13px] text-ink">Total</td><td className="r aop">{C(was.aop)}</td><td className="r">{C(was.ytd)}</td><td className="r full">{C(was.total)}</td><td className="r plan">{plan > 0 ? C(plan) : "—"}</td></tr></tfoot>
        </table>
      </CardBody></Card>}
    </div>
  );
}

export const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "");
