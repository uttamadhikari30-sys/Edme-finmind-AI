"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { DEPARTMENTS, headOf, isHidden, monthLabel, monthName, parseSheet, sheetKey, totals, type Actor, type DeptId, type Sheet, type Status, type StoredLine, type Vertical } from "@/lib/dept-costs/model";
import { actualDue } from "@/lib/dept-costs/timeline";
import ActualSheet from "@/components/dept-costs/actual-sheet";
import CostSheet from "@/components/dept-costs/cost-sheet";
import LoadFile from "@/components/dept-costs/load-file";
import Timeline, { DueLine, MonthsDue, MonthTimeline, type Dates } from "@/components/dept-costs/timeline";

type Tab = "aop" | "actual" | "next";
export type Years = { current: string; next: string; actual: { fy: string; open: number; over: number }[] };
export const statusOf = (s: Status, d: DeptId, loaded?: boolean): { label: string; pill: string } => ({
  draft: { label: "Not submitted", pill: "pill-navy" },
  submitted: { label: `With ${headOf(d)} for approval`, pill: "pill-gold" },
  hod_approved: { label: "With CFO for approval", pill: "pill-gold" },
  returned: { label: "Returned for revision", pill: "pill-red" },
  approved: { label: loaded ? "Imported from Excel" : "Approved and frozen", pill: "pill-green" },
}[s]);

export default function DeptCostsClient({ actor, years, lines, sheets, verticals, dates }: {
  actor: Actor; years: Years; lines: StoredLine[]; sheets: Sheet[]; verticals: Vertical[]; dates: Dates;
}) {
  const [tab, setTab] = useState<Tab>(() => (actor.kind === "dept" && sheets.some((s) => s.fiscal_year === years.current && s.status === "approved") ? "next" : "aop")); // the current year is done: next year is the work
  const [actualFy, setActualFy] = useState(years.actual[0].fy);
  const [dept, setDept] = useState<DeptId | null>(actor.department);
  const [dirty, setDirty] = useState(false);
  const [loading, setLoading] = useState(false);

  // On a phone the strips scroll sideways: keep the chosen tab and department in view.
  const tabStrip = useRef<HTMLDivElement>(null), deptStrip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    for (const el of [tabStrip.current, deptStrip.current]) {
      const on = el?.querySelector<HTMLElement>('[aria-selected="true"], [aria-pressed="true"]');
      if (el && on) el.scrollLeft += on.getBoundingClientRect().left - el.getBoundingClientRect().left - 16;
    }
  }, [tab, dept]);

  const leave = (go: () => void) => {
    if (dirty && !confirm("You have unsaved changes. Do you want to leave without saving?")) return;
    setDirty(false); go();
  };
  const year = years.actual.find((y) => y.fy === actualFy) ?? years.actual[0];
  const fy = tab === "next" ? years.next : tab === "actual" ? year.fy : years.current;
  /** Is this line or sheet part of a tab? Actuals are the month sheets of a year. */
  const inTab = (key: string, t: Tab) => { const s = parseSheet(key); return t === "actual" ? s.month > 0 && s.fy === year.fy : s.month === 0 && s.fy === (t === "next" ? years.next : years.current); };
  const linesOf = (d: DeptId | null) => lines.filter((l) => inTab(l.fiscal_year, tab) && (!d || l.department === d));
  const aopOf = (d: DeptId | null, y: string) => lines.filter((l) => l.fiscal_year === y && (!d || l.department === d));
  const cur = useCurrency();
  const tabTotal = (d: DeptId | null) => { const v = totals(linesOf(d)).total; return v > 0 ? formatCurrencyLakhs(v, cur) : "No cost recorded"; };
  const sheetsOf = (d: DeptId) => sheets.filter((s) => s.department === d && inTab(s.fiscal_year, tab));
  // Actual is compared with its own year's AOP, and next year's AOP with this year's.
  const compare = tab === "aop" ? null : { fy: tab === "actual" ? year.fy : years.current, label: `${tab === "actual" ? year.fy : years.current} AOP` };

  // The step this person decides: a department's head first, then the CFO.
  const mine: Status = actor.kind === "hod" ? "submitted" : "hod_approved";
  const waiting = (t: Tab) => sheets.filter((s) => s.status === mine && inTab(s.fiscal_year, t)).length;
  const depts = DEPARTMENTS.filter((d) => !actor.departments.length || actor.departments.includes(d.id));
  const deadline = tab === "actual" ? undefined : dates.deadlines.find((d) => d.fiscal_year === fy);
  const monthItems = dates.monthDays ? actualDue(sheets, dates.monthDays, dates.today).filter((x) => depts.some((d) => d.id === x.department)) : [];
  const due = (d: DeptId, cls: string) => tab === "actual"
    ? <MonthsDue items={monthItems.filter((x) => x.department === d && x.fiscal_year.startsWith(year.fy))} className={cls} />
    : <DueLine department={d} sheet={sheetsOf(d)[0]} deadline={deadline} today={dates.today} className={cls} />;
  const canLoad = (actor.kind === "cfo" || actor.kind === "finance") && tab !== "next" && !dept;

  const tabs: { id: Tab; label: string; sub: string }[] = [
    { id: "aop", label: "Current Year AOP", sub: `${years.current} · full year` },
    { id: "actual", label: "Current Year Actual", sub: `${year.fy} · month by month` },
    { id: "next", label: "Next Year AOP", sub: `${years.next} · full year` },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-stretch gap-3 flex-wrap">
        <div ref={tabStrip} className="flex max-w-full overflow-x-auto rounded-xl border border-[var(--border)] bg-card p-1" role="tablist" aria-label="Sheet">
          {tabs.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => tab !== t.id && leave(() => setTab(t.id))}
              className={cn("whitespace-nowrap px-4 py-2 rounded-lg text-left transition", tab === t.id ? "bg-navy text-white" : "text-ink-muted hover:text-navy")}>
              <span className="block text-[13.5px] font-bold">{t.label}{waiting(t.id) > 0 && actor.kind !== "dept" && actor.kind !== "ceo" && <span className="ml-2 pill pill-gold">{waiting(t.id)} to approve</span>}</span>
              <span className={cn("block text-[11.5px]", tab === t.id ? "text-white/75" : "text-ink-subtle")}>{t.sub}</span>
            </button>
          ))}
        </div>
        <div className="flex-1" />
        <div className="flex items-center gap-2">
          {tab === "actual" && years.actual.length > 1 && (
            <select aria-label="Year" value={year.fy} onChange={(e) => { const v = e.target.value; leave(() => setActualFy(v)); }} className="rounded-lg border border-[var(--border)] bg-card px-3 py-2 text-[12.5px] font-semibold text-ink-muted">
              {years.actual.map((y) => <option key={y.fy}>{y.fy}</option>)}
            </select>
          )}
          {canLoad && !loading && <button onClick={() => setLoading(true)} className="px-3.5 py-2 rounded-lg border border-[var(--border)] bg-card text-[12.5px] font-semibold text-ink-muted hover:text-navy">Import from Excel</button>}
          <a href={`/api/export/dept-costs-xlsx?sheet=${tab}&fy=${encodeURIComponent(fy)}${dept ? `&dept=${dept}` : ""}`} download className="px-3.5 py-2 rounded-lg border border-[var(--border)] bg-card text-[12.5px] font-semibold text-ink-muted hover:text-navy">Download Excel</a>
        </div>
      </div>

      {depts.length > 1 && (
        <div ref={deptStrip} role="group" aria-label="Department" className="flex gap-1 overflow-x-auto overflow-y-hidden border-b border-[var(--border)]">
          {[{ id: null, label: "All departments" }, ...depts].map((d) => (
            <button key={d.id ?? "all"} aria-pressed={dept === d.id} onClick={() => dept !== d.id && leave(() => setDept(d.id as DeptId | null))}
              className={cn("-mb-px whitespace-nowrap rounded-t-lg border border-b-0 px-4 py-2 text-left transition", dept === d.id ? "border-[var(--border)] bg-card text-navy shadow-[inset_0_3px_0_var(--navy-3)]" : "border-transparent text-ink-muted hover:bg-bg-alt hover:text-navy")}>
              <span className="block text-[13.5px] font-bold">{d.label}</span>
              <span className="block font-mono text-[12px] text-ink-subtle">{tabTotal(d.id as DeptId | null)}</span>
            </button>
          ))}
        </div>
      )}

      {canLoad && loading && <LoadFile fy={years.current} onClose={() => setLoading(false)} />}

      {!dept && (tab === "actual"
        ? <MonthTimeline actor={actor} sheets={sheets} days={dates.monthDays} items={monthItems} today={dates.today} emailOn={dates.emailOn} />
        : <Timeline key={tab} actor={actor} fy={fy} sheets={sheets} deadline={deadline} today={dates.today} emailOn={dates.emailOn} />)}

      {!dept ? (
        <Overview due={(d) => due(d, "mt-1")} actor={actor} depts={depts} mine={mine} title={`${fy} ${tab === "actual" ? "Actual" : "AOP"}`} year={tab === "actual" ? year : null}
          linesOf={linesOf} sheetsOf={sheetsOf} compare={compare && { label: compare.label, of: (d) => aopOf(d, compare.fy) }} verticals={verticals} open={(d) => leave(() => setDept(d))} />
      ) : tab === "actual" ? (
        <ActualSheet
          key={`${dept}-${year.fy}-${sheetsOf(dept).map((s) => `${s.fiscal_year}${s.status}`).sort().join()}`}
          actor={actor} department={dept} year={year} sheets={sheetsOf(dept)} lines={linesOf(dept)} aop={aopOf(dept, year.fy)} verticals={verticals} onDirty={setDirty} due={due(dept, "mt-1.5")}
        />
      ) : (
        <CostSheet
          key={`${dept}-${tab}-${sheetsOf(dept)[0]?.status ?? "new"}`}
          actor={actor} department={dept} fy={fy} sheet={sheetsOf(dept)[0]} lines={linesOf(dept)} previous={compare ? aopOf(dept, compare.fy) : []}
          previousLabel={compare?.label} spent={compare ? { label: `Spent in ${years.current}`, lines: lines.filter((l) => l.department === dept && parseSheet(l.fiscal_year).month > 0 && parseSheet(l.fiscal_year).fy === years.current) } : undefined} verticals={verticals} onDirty={setDirty} due={due(dept, "mt-1.5")}
        />
      )}
    </div>
  );
}

export function Notice({ ok, children }: { ok: boolean; children: React.ReactNode }) {
  return <div role="status" className={cn("rounded-lg border px-4 py-2.5 text-[13px] font-medium", ok ? "border-edgreen/40 bg-edgreen/[0.07] text-edgreen" : "border-edred/40 bg-edred/[0.07] text-edred")}>{children}</div>;
}

/** Every department this person looks after, and (for Finance and the CFO) where the money lands. */
function Overview({ due, actor, depts, mine, title, year, linesOf, sheetsOf, compare, verticals, open }: {
  due: (d: DeptId) => React.ReactNode; actor: Actor; depts: readonly (typeof DEPARTMENTS)[number][]; mine: Status; title: string;
  year: Years["actual"][number] | null; linesOf: (d: DeptId | null) => StoredLine[]; sheetsOf: (d: DeptId) => Sheet[];
  compare: { label: string; of: (d: DeptId | null) => StoredLine[] } | null; verticals: Vertical[]; open: (d: DeptId) => void;
}) {
  const cur = useCurrency();
  const C = (v: number) => formatCurrencyLakhs(v, cur);
  const all = totals(linesOf(null)), prev = compare ? totals(compare.of(null)).total : 0;
  // Finance and the CFO total only what heads have approved, so say what is left out.
  const pending = depts.filter((d) => sheetsOf(d.id).some((s) => isHidden(actor, d.id, s.status))).length;

  // A cost is shown landing on a vertical once the department's head approves it.
  const flow = useMemo(() => {
    const status = new Map(depts.flatMap((d) => sheetsOf(d.id)).map((s) => [`${s.department}|${s.fiscal_year}`, s.status]));
    const at = (want: Status) => totals(linesOf(null).filter((l) => status.get(`${l.department}|${l.fiscal_year}`) === want));
    const approved = at("approved"), waiting = at("hod_approved");
    const rows = verticals.map((v) => ({ name: v.name, approved: approved.byVertical[v.id] ?? 0, waiting: waiting.byVertical[v.id] ?? 0 })).filter((r) => r.approved + r.waiting > 0).sort((a, b) => b.approved + b.waiting - a.approved - a.waiting);
    return { rows, common: { approved: approved.common, waiting: waiting.common } };
  }, [depts, sheetsOf, linesOf, verticals]);

  const status = (d: DeptId) => {
    const ss = sheetsOf(d), s = ss[0];
    if (year) return <Months year={year} department={d} sheets={ss} />;
    const st = statusOf(s?.status ?? "draft", d, s?.loaded);
    return (
      <>
        <span className={cn("pill", st.pill)}>{linesOf(d).length || s ? st.label : "Not started"}</span>
        {s?.status === "submitted" && <div className="mt-1 text-[11.5px] text-ink-subtle">Submitted by {s.submitted_by_name}, {when(s.submitted_at)}</div>}
        {s?.status === "approved" && s.loaded && <div className="mt-1 text-[11.5px] text-ink-subtle">By {s.submitted_by_name}, {when(s.submitted_at)}</div>}
        {s?.status === "hod_approved" && <div className="mt-1 text-[11.5px] text-ink-subtle">{s.hod_at ? `${headOf(d)} approved: ${s.hod_by_name}, ${when(s.hod_at)}` : `Submitted by ${s.submitted_by_name}, ${when(s.submitted_at)}`}</div>}
      </>
    );
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {[
          { label: `Total cost · ${title}`, value: C(all.total), sub: pending > 0 ? `Excludes costs in ${pending} department${pending === 1 ? "" : "s"}  pending approval by the head` : compare ? (prev > 0 ? `${compare.label}: ${C(prev)}${year ? ` for the full year, ${((all.total / prev) * 100).toFixed(1)}% spent` : ""}` : `${compare.label} has no costs recorded`) : "Full year" },
          { label: "Common cost", value: C(all.common), sub: "Distributed through the Allocation Rules" },
          { label: "Direct to verticals", value: C(all.vertical), sub: "Charged directly to the vertical" },
        ].map((k) => (
          <Card key={k.label}><CardBody className="py-4">
            <div className="text-[12px] font-semibold text-ink-subtle">{k.label}</div>
            <div className="mt-1.5 font-mono text-[24px] font-bold text-navy tabular">{k.value}</div>
            <div className="mt-1 text-[12px] text-ink-subtle">{k.sub}</div>
          </CardBody></Card>
        ))}
      </div>

      <Card><CardBody className="p-0 overflow-x-auto">
        <table className="fm-table">
          <thead><tr>
            <th>Department</th><th>{year ? "Months" : "Status"}</th>{compare && <th className="r">{compare.label}</th>}
            <th className="r">{title}</th><th className="r">Common</th><th className="r">Direct to verticals</th><th />
          </tr></thead>
          <tbody>
            {depts.map((d) => {
              const ls = linesOf(d.id), t = totals(ls), ss = sheetsOf(d.id);
              const act = actor.kind !== "ceo" && ss.some((s) => s.status === mine), hide = !ls.length && ss.some((s) => isHidden(actor, d.id, s.status));
              return (
                <tr key={d.id}>
                  <td className="text-[13px] font-semibold text-ink"><span className="mr-2">{d.icon}</span>{d.label}</td>
                  <td>{status(d.id)}{due(d.id)}</td>
                  {compare && <td className="r text-ink-subtle">{C(totals(compare.of(d.id)).total)}</td>}
                  {hide ? <td colSpan={3} className="r text-[12px] text-ink-subtle">Displayed once the {headOf(d.id) ?? "department"} {headOf(d.id) ? "approves" : "submits"}</td> : <><td className="r font-bold text-navy">{C(t.total)}</td><td className="r">{C(t.common)}</td><td className="r">{C(t.vertical)}</td></>}
                  <td className="text-right"><button onClick={() => open(d.id)} className={cn("px-3 py-1.5 rounded-lg text-[12px] font-semibold", act ? "bg-navy text-white" : "text-navy hover:underline")}>{act ? "Review" : "Open"}</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </CardBody></Card>

      {actor.kind !== "hod" && <Card><CardBody className="p-0 overflow-x-auto">
        <div className="px-5 py-3.5">
          <h3 className="font-serif text-[16px] font-bold text-navy">Cost allocation summary</h3>
          <p className="mt-0.5 text-[12.5px] text-ink-subtle">Updated when a department&apos;s head approves. Cost is included in the P&amp;L on CFO approval, or on import from Excel.</p>
        </div>
        <table className="fm-table">
          <thead><tr><th>Charged to</th><th className="r">Pending with the CFO</th><th className="r">Included in P&amp;L</th></tr></thead>
          <tbody>
            {flow.rows.map((r) => <tr key={r.name}><td className="text-[13px] text-ink">{r.name}</td><td className="r text-gold">{C(r.waiting)}</td><td className="r font-bold text-navy">{C(r.approved)}</td></tr>)}
            <tr><td className="text-[13px] font-semibold text-ink">Common Cost, through Allocation Rules</td><td className="r text-gold">{C(flow.common.waiting)}</td><td className="r font-bold text-navy">{C(flow.common.approved)}</td></tr>
          </tbody>
        </table>
      </CardBody></Card>}
    </div>
  );
}

/** A department's year at a glance: one marker per finished month, then a count in words. */
function Months({ year, department, sheets }: { year: Years["actual"][number]; department: DeptId; sheets: Sheet[] }) {
  const list = Array.from({ length: year.over }, (_, i) => ({ m: i + 1, s: sheets.find((x) => x.fiscal_year === sheetKey(year.fy, i + 1))?.status ?? ("draft" as Status) }));
  const n = (s: Status) => list.filter((x) => x.s === s).length;
  const words = [[n("approved"), "approved"], [n("hod_approved"), "with the CFO"], [n("submitted"), `with ${headOf(department)}`], [n("returned"), "returned"], [n("draft"), "not submitted"]].filter(([c]) => c).map(([c, w]) => `${c} ${w}`).join(", ");
  const tone: Record<Status, string> = { approved: "bg-edgreen/20 text-edgreen", hod_approved: "bg-gold/20 text-gold", submitted: "bg-gold/20 text-gold", returned: "bg-edred/20 text-edred", draft: "border border-[var(--border)] text-ink-subtle" };
  if (!list.length) return <span className="text-[12px] text-ink-subtle">No month has closed</span>;
  return (
    <>
      <div className="flex gap-1" aria-hidden>{list.map(({ m, s }) => <span key={m} title={`${monthLabel(year.fy, m)}: ${statusOf(s, department).label}`} className={cn("grid h-5 w-8 place-items-center rounded text-[11px] font-semibold", tone[s])}>{monthName(m)}</span>)}</div>
      <div className="mt-1 text-[11.5px] text-ink-subtle">{words}</div>
    </>
  );
}

export const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }) : "");
