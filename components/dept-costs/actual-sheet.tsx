"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ALLOCATED_LABEL, canEnter, canRevise, deptLabel, EXPENSE_HEADS, headOf, isHidden, lineKey, lineProblem, monthLabel, monthName, monthsLabel, parseSheet, toGrid, totals, type Actor, type DeptId, type GridRow, type Sheet, type Status, type StoredLine, type Vertical } from "@/lib/dept-costs/model";
import { Notice, when } from "@/components/dept-costs/dept-costs-client";
import { Btn, ChargeTo, Stat, field, grouped, rs, typed } from "@/components/dept-costs/cost-sheet";
import { useUnsaved } from "@/lib/ui/unsaved";
import UploadSheet from "@/components/dept-costs/upload-sheet";
import type { FileRow } from "@/lib/dept-costs/read-sheet";

/** `plan` marks a vendor brought in from the AOP; it is not stored until it has a cost. */
type Row = Omit<GridRow, "amounts"> & { cells: string[]; plan: boolean; id: number };
type Action = "submit" | "hod_approve" | "approve" | "return" | "reopen";
let seq = 0;
/** A vendor charged to two verticals is two lines, each with its own AOP. */
const rowKey = (l: Pick<GridRow, "vendor_name" | "expense_head" | "allocation" | "business_unit_id">) => `${lineKey(l)}|${l.allocation}|${l.business_unit_id ?? ""}`;

/** One department's actual cost for a year, a column per month. Each month is
 *  submitted, approved and frozen on its own, several at a time if wanted. */
export default function ActualSheet({ actor, department, year, sheets, lines, aop, verticals, onDirty, due }: {
  actor: Actor; department: DeptId; year: { fy: string; open: number; over: number }; sheets: Sheet[]; lines: StoredLine[]; aop: StoredLine[];
  verticals: Vertical[]; onDirty: (d: boolean) => void; due?: React.ReactNode;
}) {
  const router = useRouter();
  const { fy, open, over } = year;
  const months = useMemo(() => Array.from({ length: open }, (_, i) => i + 1), [open]);
  const sheetOf = (m: number) => sheets.find((s) => parseSheet(s.fiscal_year).month === m);
  const status = (m: number): Status => sheetOf(m)?.status ?? "draft";
  const head = headOf(department), next = head ?? "CFO";

  const [revising, setRevising] = useState(false);
  const enters = (m: number) => canEnter(actor, department) && ["draft", "returned"].includes(status(m));
  const editable = (m: number) => enters(m) || (revising && canRevise(actor, status(m)));
  const canEdit = months.some(editable);

  const start = (): Row[] => {
    const rows: Row[] = toGrid(lines, months).map(({ amounts, ...r }) => ({ ...r, cells: amounts.map((a) => (a === null ? "" : String(a))), plan: false, id: ++seq }));
    const have = new Set(rows.map(rowKey));
    for (const l of aop) {
      if (have.has(rowKey(l))) continue;
      have.add(rowKey(l));
      rows.push({ department, vendor_name: l.vendor_name, expense_head: l.expense_head, allocation: l.allocation, business_unit_id: l.business_unit_id, remarks: null, cells: months.map(() => ""), plan: true, id: ++seq });
    }
    return rows;
  };
  const [rows, setRows] = useState<Row[]>(start);
  const linesFor = (rs_: Row[], m: number) => rs_.filter((r) => r.cells[m - 1] !== "").map((r) => ({ vendor_name: r.vendor_name.trim(), expense_head: r.expense_head.trim(), amount_inr: Number(r.cells[m - 1]), allocation: r.allocation, business_unit_id: r.allocation === "vertical" ? r.business_unit_id : null, remarks: r.remarks }));
  // What the database holds for each month, so a save sends only the months that changed.
  const saved = useRef<string[]>([]);
  if (!saved.current.length) saved.current = months.map((m) => JSON.stringify(linesFor(rows, m)));
  // The version of each month these numbers came from; a stale one is refused.
  const [versions, setVersions] = useState<Record<number, number>>(() => Object.fromEntries(months.map((m) => [m, sheetOf(m)?.version ?? 0])));

  const [dirty, setDirtyState] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [ask, setAsk] = useState<Action | null>(null);
  const [picked, setPicked] = useState<number[]>([]);
  const [note, setNote] = useState("");
  const [read, setRead] = useState<string | null>(null);
  const setDirty = (d: boolean) => { setDirtyState(d); onDirty(d); };
  useUnsaved(dirty);

  const num = (s: string) => Number(s) || 0;
  const rowTotal = (r: Row) => r.cells.reduce((t, c) => t + num(c), 0);
  const monthTotal = (m: number) => rows.reduce((t, r) => t + num(r.cells[m - 1]), 0);
  const t = totals(rows.map((r) => ({ ...r, amount_inr: rowTotal(r) })));
  const plan = useMemo(() => {
    const by = new Map<string, number>();
    for (const l of aop) by.set(rowKey(l), (by.get(rowKey(l)) ?? 0) + l.amount_inr);
    return by;
  }, [aop]);
  const planTotal = totals(aop).total;
  const lastWith = months.filter((m) => rows.some((r) => r.cells[m - 1] !== "")).pop() ?? 1;
  const firstOf = new Map<string, number>(); // a vendor split over two rows shows its AOP once
  rows.forEach((r) => { if (!firstOf.has(rowKey(r))) firstOf.set(rowKey(r), r.id); });
  const vName = (id: string | null) => verticals.find((v) => v.id === id)?.name ?? "—";

  const change = (f: (r: Row[]) => Row[]) => { setRows(f); setDirty(true); setDone(null); };
  const edit = (id: number, patch: Partial<Row>) => change((x) => x.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const setCell = (id: number, m: number, v: string) => change((x) => x.map((r) => (r.id === id ? { ...r, cells: r.cells.map((c, i) => (i === m - 1 ? v : c)) } : r)));
  /** A block copied from Excel fills down and across from the cell it is pasted in. */
  function paste(e: React.ClipboardEvent, at: number, m: number) {
    const block = e.clipboardData.getData("text").replace(/\r?\n$/, "").split(/\r?\n/).map((l) => l.split("\t"));
    if (block.length === 1 && block[0].length === 1) return;
    e.preventDefault();
    change((x) => x.map((r, i) => {
      const src = block[i - at];
      return src ? { ...r, cells: r.cells.map((c, j) => { const v = src[j + 1 - m]; return v === undefined || !editable(j + 1) ? c : typed(v) ?? c; }) } : r;
    }));
  }

  /** The file's figures go into months still open; a blank cell changes nothing. */
  function fromFile(list: FileRow[], note: string) {
    const used = new Set<number>();
    change((x) => {
      const out = [...x];
      for (const { amounts, source_key: _s, ...l } of list) {
        const cells = amounts.map((a, i) => (a === null || !editable(i + 1) ? null : String(a)));
        const at = out.findIndex((r) => !used.has(r.id) && rowKey(r) === rowKey(l));
        const base: Row = at >= 0 ? out[at] : { department, ...l, cells: months.map(() => ""), plan: true, id: ++seq };
        const row = { ...base, cells: base.cells.map((c, i) => cells[i] ?? c) };
        used.add(row.id);
        if (at >= 0) out[at] = row; else if (cells.some((c) => c !== null)) out.push(row);
      }
      return out;
    });
    setTried(false); setErr(null); setRead(note);
  }

  function problem(r: Row): string | null {
    const empty = r.cells.every((c) => c === "");
    if (empty && r.plan) return null;
    return lineProblem({ ...r, amount_inr: 0 }) ?? (empty ? "Enter a cost for at least one month" : r.cells.some((c) => c !== "" && !Number.isFinite(Number(c))) ? "Enter a valid cost" : null);
  }

  async function call(body: object): Promise<{ versions: Record<number, number> } | null> {
    try {
      const r = await fetch("/api/dept-costs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ department, fy, ...body }) });
      const j = await r.json().catch(() => ({}));
      if (r.ok && j.ok) return j;
      setErr(j.error || (r.redirected ? "Your session has ended. Please sign in again in another tab, then return here to save." : "The request could not be completed. Please try again."));
    } catch { setErr("The request could not be completed. Please check your connection and try again."); }
    return null;
  }
  async function save(): Promise<Record<number, number> | null> {
    setTried(true); setErr(null);
    const bad = rows.findIndex(problem);
    if (bad >= 0) { setErr(`Line ${bad + 1}: ${problem(rows[bad])!.toLowerCase()}.`); return null; }
    const changed = months.filter((m) => editable(m) && JSON.stringify(linesFor(rows, m)) !== saved.current[m - 1]);
    let v = versions;
    if (changed.length) {
      const res = await call({ action: "save", months: changed.map((m) => ({ month: m, version: versions[m], lines: linesFor(rows, m) })) });
      if (!res) return null;
      changed.forEach((m) => (saved.current[m - 1] = JSON.stringify(linesFor(rows, m))));
      v = { ...versions, ...res.versions };
      setVersions(v);
    }
    setDirty(false); setTried(false);
    return v;
  }
  async function onSave() {
    setBusy(true);
    if (await save()) { setDone(revising ? "Changes saved." : "Draft saved."); setRevising(false); router.refresh(); }
    setBusy(false);
  }

  // Which months each decision can cover for this person.
  const choices = (a: Action): number[] => months.filter((m) =>
    a === "submit" ? m <= over && enters(m) && linesFor(rows, m).length > 0
    : a === "reopen" ? actor.kind === "cfo" && status(m) === "approved"
    : actor.kind === "hod" ? a !== "approve" && status(m) === "submitted"
    : status(m) === "hod_approved" && (a === "approve" ? actor.kind === "cfo" : a === "return" && ["cfo", "finance"].includes(actor.kind)));
  const open_ = (a: Action) => {
    setErr(null); setDone(null); setNote("");
    if (a === "submit") {
      setTried(true);
      const bad = rows.findIndex(problem);
      if (bad >= 0) return setErr(`Line ${bad + 1}: ${problem(rows[bad])!.toLowerCase()}.`);
      if (!choices(a).length) return setErr("No closed month has a cost to submit. Enter 0 for months with no expenditure.");
    }
    const c = choices(a);
    setPicked(["return", "reopen"].includes(a) && c.length > 1 ? [] : c);
    setAsk(a);
  };
  async function confirm() {
    if (!ask) return;
    const reason = ask === "return" || ask === "reopen";
    if (!picked.length) return setErr("Select at least one month.");
    if (reason && !note.trim()) return setErr(ask === "return" ? "Please specify the changes required." : "Please state the reason for unfreezing.");
    setBusy(true); setErr(null);
    const v = ask === "submit" && dirty ? await save() : versions;
    if (v && (await call({ action: ask, months: picked.map((m) => ({ month: m, version: v[m] })), note: reason ? note.trim() : undefined }))) setAsk(null);
    router.refresh();
    setBusy(false);
  }

  const forgotten = months.filter((m) => m <= over && enters(m) && !linesFor(rows, m).length);
  const pickedTotal = picked.reduce((s, m) => s + monthTotal(m), 0);
  const VERB: Record<Action, string> = { submit: `Submit to ${next}`, hod_approve: "Approve", approve: "Approve and freeze", return: "Return for revision", reopen: "Unfreeze" };
  const actions = (actor.kind === "hod" ? ["hod_approve", "return"] : ["approve", "return", "reopen"]).filter((a) => choices(a as Action).length) as Action[];
  const canReviseAny = months.some((m) => canRevise(actor, status(m)));
  const sentBack = group(months.filter((m) => status(m) === "returned" && sheetOf(m)?.note), (m) => `${sheetOf(m)!.reviewed_by_name}|${sheetOf(m)!.note}`);
  const changedBy = group(months.filter((m) => sheetOf(m)?.edited_at && !isHidden(actor, department, status(m))), (m) => sheetOf(m)!.edited_by_name ?? "");
  const pillOf = (m: number): [string, string] => {
    const s = status(m);
    return s === "approved" ? ["Frozen", "text-edgreen"] : s === "submitted" ? [`With ${head}`, "text-gold"] : s === "hod_approved" ? ["With CFO", "text-gold"] : s === "returned" ? ["Returned", "text-edred"] : m > over ? ["In progress", "text-ink-subtle"] : ["Not submitted", "text-ink-subtle"];
  };
  const cellWidth = canEdit ? 134 : 112;
  const stick = "sticky left-0 z-[1] bg-card";

  return (
    <div className="space-y-4">
      <Card><CardBody className="py-4">
        <div className="flex items-start gap-x-8 gap-y-4 flex-wrap">
          <div className="min-w-[180px]">
            <h3 className="font-serif text-[18px] font-bold text-navy">{deptLabel(department)} · {fy} Actual</h3>
            <p className="mt-1 text-[12.5px] text-ink-subtle">{months.filter((m) => status(m) === "approved").length} of {over} closed months approved{sheets.some((x) => x.loaded && x.status === "approved") && ". Imported from Excel; to correct it, import the file again from All departments"}</p>
            {due}
          </div>
          <Stat label={`Actual, ${monthsLabel(fy, months.slice(0, lastWith))}`} value={rs(t.total)} strong />
          <Stat label="AOP, full year" value={planTotal > 0 ? rs(planTotal) : "No AOP available"} note={planTotal > 0 ? `${((t.total / planTotal) * 100).toFixed(1)}% spent` : undefined} />
          <Stat label="Common cost" value={rs(t.common)} />
          <Stat label="Direct to verticals" value={rs(t.vertical)} />
        </div>
        {sentBack.map((g) => <div key={g[0]} className="mt-3 rounded-lg border border-edred/30 bg-edred/[0.06] px-4 py-2.5 text-[13px] text-ink"><b>{sheetOf(g[0])!.reviewed_by_name} returned {monthsLabel(fy, g)}:</b> {sheetOf(g[0])!.note}</div>)}
        {changedBy.map((g) => <p key={g[0]} className="mt-2 text-[13px] text-ink"><b>Changed during review</b> by {sheetOf(g[0])!.edited_by_name}: {monthsLabel(fy, g)}. The earlier amount was {rs(g.reduce((s, m) => s + Number(sheetOf(m)!.submitted_inr ?? 0), 0))}.</p>)}

        {!canEdit && (actions.length > 0 || canReviseAny) && (
          <div className="mt-4 flex gap-2 flex-wrap">
            {actions.map((a) => <Btn key={a} main={a === "approve" || a === "hod_approve"} onClick={() => open_(a)}>{VERB[a]}</Btn>)}
            {canReviseAny && <Btn onClick={() => { setRevising(true); setAsk(null); setErr(null); setDone(null); }}>Edit costs</Btn>}
            {actor.kind === "finance" && canReviseAny && <span className="self-center text-[12.5px] text-ink-subtle">The CFO gives the final approval.</span>}
          </div>
        )}

        {ask && (
          <div className="mt-4 rounded-xl border border-navy/25 bg-navy/[0.04] p-4">
            <p className="text-[13.5px] font-semibold text-ink">
              {{ submit: `Select the months to submit to the ${next}. Submitted months cannot be edited unless they are returned.`, hod_approve: "Select the months to approve. They will be forwarded to Finance and the CFO.", approve: "Select the months to approve. They will be included in the P&L and frozen.", return: "Select the months to return and state the changes required.", reopen: "Select the months to unfreeze and state the reason. They are excluded from the P&L until approved again." }[ask]}
            </p>
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Months">
              {choices(ask).map((m) => {
                const on = picked.includes(m);
                return <button key={m} type="button" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((x) => x !== m) : [...picked, m])} className={cn("rounded-lg border px-3 py-1.5 text-[12.5px] font-semibold", on ? "border-navy bg-navy text-white" : "border-[var(--border)] bg-card text-ink-muted")}>{monthLabel(fy, m)}<span className={cn("ml-2 font-mono font-normal", on ? "text-white/80" : "text-ink-subtle")}>{rs(monthTotal(m))}</span></button>;
              })}
            </div>
            {ask === "submit" && forgotten.length > 0 && <p className="mt-2 text-[12.5px] text-gold">No cost entered for {monthsLabel(fy, forgotten)}. Enter 0 where there was no expenditure.</p>}
            {(ask === "return" || ask === "reopen") && <textarea aria-label="Reason" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} rows={2} className={cn(field, "mt-3")} />}
            <div className="mt-3 flex items-center gap-2">
              <Btn main busy={busy || !picked.length} onClick={confirm}>{busy ? "Working…" : VERB[ask]}</Btn>
              <Btn onClick={() => { setAsk(null); setErr(null); }}>Cancel</Btn>
              {picked.length > 0 && <span className="text-[12.5px] text-ink-subtle">{picked.length} month{picked.length === 1 ? "" : "s"}, {rs(pickedTotal)}</span>}
            </div>
          </div>
        )}
        {err && <div className="mt-3"><Notice ok={false}>{err}</Notice></div>}
        {done && !dirty && <div className="mt-3"><Notice ok>{done}</Notice></div>}
      </CardBody></Card>

      <Card><CardBody className="p-0">
        {canEdit && (
          <div className="flex items-center gap-2 flex-wrap px-5 py-3.5 border-b border-[var(--border)]">
            <Btn onClick={() => change((x) => [...x, { department, vendor_name: "", expense_head: "", allocation: "common", business_unit_id: null, remarks: null, cells: months.map(() => ""), plan: false, id: ++seq }])}>Add vendor</Btn>
            {!revising && <UploadSheet department={department} sheet="actual" fy={fy} onRows={fromFile} onError={setErr} />}
            <span className="text-[12px] text-ink-subtle">{read && dirty ? read : "Figures can also be pasted from Excel."}</span>
            <div className="flex-1" />
            {dirty && <span className="text-[12.5px] text-gold font-semibold">Unsaved changes</span>}
            {revising && <Btn busy={busy} onClick={() => { setRows(start()); setDirty(false); setTried(false); setErr(null); setRevising(false); }}>Cancel</Btn>}
            <Btn main={revising} busy={busy || !dirty} onClick={onSave}>{busy ? "Saving…" : revising ? "Save changes" : "Save draft"}</Btn>
            {!revising && canReviseAny && <Btn busy={busy || dirty} onClick={() => { setRevising(true); setAsk(null); }}>Edit submitted months</Btn>}
            {!revising && months.some(enters) && <Btn main busy={busy} onClick={() => open_("submit")}>Submit to {next}</Btn>}
          </div>
        )}
        {!rows.length ? (
          <div className="px-6 py-14 text-center">
            <p className="text-[15px] font-semibold text-ink">{canEdit ? "No vendors added" : "No costs to display"}</p>
            <p className="mt-1.5 text-[13px] text-ink-subtle">{canEdit ? "Add a vendor, then enter its cost for each month. Vendors in your AOP are listed automatically." : head ? `Months are displayed once the ${head} approves it.` : "Months are displayed once submitted."}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="fm-table" style={{ minWidth: 640 + open * cellWidth }}>
              <thead><tr>
                <th className="sticky left-0 z-[2]" style={{ minWidth: 190 }}>Vendor</th><th style={{ minWidth: 160 }}>Expense head</th><th style={{ minWidth: canEdit ? 180 : 150 }}>Charge to</th>
                {months.map((m) => <th key={m} className="r" style={{ minWidth: cellWidth }}>{monthLabel(fy, m)}</th>)}
                <th className="r" style={{ minWidth: 120 }}>Total (₹)</th><th className="r" style={{ minWidth: 120 }}>AOP, full year</th>{canEdit && <th style={{ width: 36 }} />}
              </tr></thead>
              <tbody>
                <tr>
                  <td className={cn(stick, "text-[12px] font-semibold text-ink-subtle")}>Status</td><td /><td />
                  {months.map((m) => { const [label, tone] = pillOf(m), s = sheetOf(m); return <td key={m} className={cn("r text-[11.5px] font-semibold", tone)} title={s?.submitted_at ? `Submitted by ${s.submitted_by_name}, ${when(s.submitted_at)}` : undefined}>{label}</td>; })}
                  <td /><td />{canEdit && <td />}
                </tr>
                {rows.map((r, i) => {
                  const locked = r.cells.some((c, j) => c !== "" && !editable(j + 1));
                  const need = tried && canEdit ? problem(r) : null;
                  const mark = (on: boolean) => (need && on ? "border-edred" : "");
                  const aopFor = firstOf.get(rowKey(r)) === r.id ? plan.get(rowKey(r)) : undefined;
                  return (
                    <tr key={r.id}>
                      {canEdit && !locked ? (
                        <>
                          <td className={stick}><input aria-label={`Vendor, line ${i + 1}`} placeholder="Vendor name" maxLength={200} value={r.vendor_name} onChange={(e) => edit(r.id, { vendor_name: e.target.value })} className={cn(field, mark(!r.vendor_name.trim()))} /></td>
                          <td><input aria-label={`Expense head, line ${i + 1}`} list="dc-act-heads" placeholder="Expense head" maxLength={200} value={r.expense_head} onChange={(e) => edit(r.id, { expense_head: e.target.value })} className={cn(field, mark(!r.expense_head.trim()))} /></td>
                          <td><ChargeTo label={`Charge to, line ${i + 1}`} row={r} verticals={verticals} onChange={(p) => edit(r.id, p)} /></td>
                        </>
                      ) : (
                        <>
                          <td className={cn(stick, "text-[13px] font-semibold text-ink")} title={canEdit ? "A month with this vendor is already submitted, so the name cannot change." : r.remarks ?? undefined}>{r.vendor_name}</td>
                          <td className="text-[13px] text-ink-muted">{r.expense_head}</td>
                          <td className="text-[13px] text-ink-muted">{r.allocation === "vertical" ? vName(r.business_unit_id) : ALLOCATED_LABEL[r.allocation]}</td>
                        </>
                      )}
                      {months.map((m) => {
                        const c = r.cells[m - 1];
                        return editable(m)
                          ? <td key={m}><input aria-label={`${monthName(m)} cost, line ${i + 1}`} inputMode="decimal" value={c === "" || c.endsWith(".") ? c : grouped(c)} onPaste={(e) => paste(e, i, m)} onChange={(e) => { const v = typed(e.target.value); if (v !== null) setCell(r.id, m, v); }} className={cn(field, "px-2 text-right font-mono", mark(r.cells.every((x) => x === "")))} /></td>
                          : <td key={m} className={cn("r", c === "" ? "text-ink-subtle" : "text-ink")}>{c === "" ? "—" : Math.round(num(c)).toLocaleString("en-IN")}</td>;
                      })}
                      <td className="r font-bold text-navy">{Math.round(rowTotal(r)).toLocaleString("en-IN")}</td>
                      <td className="r text-ink-subtle">{aopFor === undefined ? "—" : Math.round(aopFor).toLocaleString("en-IN")}</td>
                      {canEdit && <td>{!locked && !r.plan && <button aria-label={`Remove line ${i + 1}`} title="Remove" onClick={() => change((x) => x.filter((y) => y.id !== r.id))} className="px-2 py-1 text-[15px] text-ink-subtle hover:text-edred">×</button>}</td>}
                    </tr>
                  );
                })}
                <tr className="font-bold"><td className={cn(stick, "text-[13px] text-navy")}>Total</td><td /><td />{months.map((m) => <td key={m} className="r text-navy">{Math.round(monthTotal(m)).toLocaleString("en-IN")}</td>)}<td className="r text-navy">{Math.round(t.total).toLocaleString("en-IN")}</td><td className="r text-ink-subtle">{planTotal > 0 ? Math.round(planTotal).toLocaleString("en-IN") : "—"}</td>{canEdit && <td />}</tr>
              </tbody>
            </table>
            {canEdit && <datalist id="dc-act-heads">{[...new Set([...aop.map((l) => l.expense_head), ...EXPENSE_HEADS])].map((v) => <option key={v} value={v} />)}</datalist>}
          </div>
        )}
      </CardBody></Card>
    </div>
  );
}

function group(list: number[], by: (m: number) => string): number[][] {
  const g = new Map<string, number[]>();
  for (const m of list) g.set(by(m), [...(g.get(by(m)) ?? []), m]);
  return [...g.values()];
}
