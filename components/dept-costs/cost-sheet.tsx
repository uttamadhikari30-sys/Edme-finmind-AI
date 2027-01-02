"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import { readCell } from "@/lib/amount";
import { IN_RUPEES, TypedAs } from "@/components/ui/amount-input";
import { expenseAmounts, fieldAmount, unitOf as unitName, useCurrency } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { ALLOCATED_LABEL, canEnter, canRevise, enteredBy, EXPENSE_HEADS, headOf, isHidden, opensWhen, sheetLabel, submitsTo, totals, unitOf, type Actor, type Line, type Sheet, type SheetId, type StoredLine, type Vertical, type Allocation } from "@/lib/dept-costs/model";
import { headings, sameName, sheetRows, sumYear, type YearRow } from "@/lib/dept-costs/one-sheet";
import { blank, fixedCharge, fromFile, inYear, isBlank, isOwn, keepVendor, nextPart, openVendor, planned, problemOf, thisYearOf, toRow, typeCost, typeVendor, yearPart, type Row, type Stored } from "@/lib/dept-costs/sheet-edit";
import { countOf, countText, diffOf, putBack, removedFrom, rowFor, stateOf, track, withoutNext, type Tracked, type Was } from "@/lib/dept-costs/review";
import { Notice, statusOf, when } from "@/components/dept-costs/dept-costs-client";
import { useUnsaved } from "@/lib/ui/unsaved";
import UploadSheet from "@/components/dept-costs/upload-sheet";
import type { FileRow } from "@/lib/dept-costs/read-sheet";

export const field = "w-full rounded-md border border-[var(--border)] bg-card px-2.5 py-2 text-[13px] text-ink focus:border-navy outline-none";

/** One sheet, of a department or of a vertical's Sales Team: this year, in which a vendor can be renamed and an expense added,
 *  beside next year's AOP, which the department, the Business Head, Finance, the CFO or the Owner enters here, then the approval
 *  of the department's head and of the CFO. */
export default function CostSheet({ actor, department, current, closed, fy, sheet, thisSheet, lines, submitted, year, stored, frozen, verticals, heads, onDirty, due }: {
  actor: Actor; department: SheetId; current: string; /** The year beside the AOP has ended: its vendors and expenses stay as they are. */ closed?: boolean; fy: string; sheet?: Sheet; /** This year's. */ thisSheet?: Sheet; lines: StoredLine[]; /** Next year's AOP as it was submitted last. */ submitted?: Was[]; year: { rows: YearRow[]; last: number };
  /** What was changed this year so far. */ stored: Stored; /** The months of this year that Finance has frozen. */ frozen: number[];
  verticals: Vertical[]; /** The department heads with a login, for Finance, the CFO and the Owner. */ heads: string[]; onDirty: (d: boolean) => void; due?: React.ReactNode;
}) {
  const router = useRouter();
  const cur = useCurrency(), { C, fine, num } = expenseAmounts(cur);
  const status = sheet?.status ?? "draft", last = year.last;
  const mayEnter = canEnter(actor, department), changes = mayEnter && !closed, enters = mayEnter && (status === "draft" || status === "returned");
  const revises = canRevise(actor, status);
  const [revising, setRevising] = useState(false);
  // The two parts of the sheet: next year's AOP has its approval steps, this year stays open to whoever enters it.
  const nextEdit = enters || (revises && revising), yearEdit = changes && (enters || revising), canEdit = nextEdit || yearEdit, /** Only this year is edited, so next year takes less room. */ slim = yearEdit && !nextEdit;
  const head = headOf(department), name = sheetLabel(department, verticals), /** A vertical's sheet is all charged to that vertical. */ fixed = fixedCharge(department), shared = department === "sales";
  const hidden = !!sheet && isHidden(actor, status);
  const next = submitsTo(actor, department, heads), /** The CFO and the Owner do not submit to themselves. */ self = actor.kind === "cfo" && next === "CFO", /** Nobody can give the head's approval yet. */ absent = !!head && revises && next === "CFO", submitLabel = self ? "Submit for approval" : `Submit to ${next}`;
  // Whose decision it is now.
  const decides = ((status === "submitted" && actor.kind === "hod") || (status === "hod_approved" && actor.kind === "cfo"));
  const returns = decides || (status === "hod_approved" && actor.kind === "finance"), reopens = actor.kind === "cfo" && status === "approved";
  // The version these rows came from. Saving moves it on; if anyone else saves
  // first, the database refuses ours instead of overwriting theirs.
  const at = { next: sheet?.version ?? 0, year: thisSheet?.version ?? 0 };
  const [version, setVersion] = useState(at);
  const load = () => track(sheetRows(year.rows, lines).map(toRow), submitted);
  const [rows, setRows] = useState<Tracked[]>(load);
  const [dirty, setDirtyState] = useState(false);
  // A part goes with a save only when it differs from what was loaded.
  const parts = (r: Row[]) => ({ year: yearPart(r, stored, last, nextEdit), next: nextPart(r, last) });
  const asText = (p: ReturnType<typeof parts>) => ({ year: JSON.stringify(p.year), next: JSON.stringify(p.next) });
  const [saved, setSaved] = useState(() => asText(parts(rows)));
  // After a save, or a change by someone else, the page brings new figures. They replace the rows unless
  // something is typed, or they are older than what was just saved.
  const [seen, setSeen] = useState({ year, lines, submitted });
  if (!dirty && (seen.year !== year || seen.lines !== lines || seen.submitted !== submitted) && at.next >= version.next && at.year >= version.year) {
    const r = load();
    setSeen({ year, lines, submitted }); setRows(r); setSaved(asText(parts(r))); setVersion(at);
  }
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [ask, setAsk] = useState<"return" | "reopen" | "hod_approve" | "approve" | "submit" | null>(null);
  const [note, setNote] = useState("");

  const setDirty = (d: boolean) => { setDirtyState(d); onDirty(d); };
  useUnsaved(dirty);

  // What differs from the submitted sheet: once Finance or the CFO has changed it, and while they do.
  const before = seen.submitted && (revises || sheet?.edited_at) && status !== "draft" ? seen.submitted : undefined;
  const n = before && countOf(rows, before), gone = before ? removedFrom(rows, before) : [], /** From the start of editing, so that the table does not move at the first change. */ review = !!n && (nextEdit || n.all > 0);
  const [changedOnly, setChangedOnly] = useState(false), filter = changedOnly && !!n?.all;
  const [find, setFind] = useState("");
  const h = headings(current, fy, last), was = useMemo(() => sumYear(rows.map((r) => thisYearOf(r, last)).filter((r): r is NonNullable<typeof r> => !!r)), [rows, last]);
  // The actual of an added expense goes to the months Finance has not frozen.
  const shut = !last ? `No actual is recorded yet. Enter the cost under ${h.rest}.` : Array.from({ length: last }, (_, i) => i + 1).every((m) => frozen.includes(m)) ? `The months ${h.notes.ytd} are frozen.${last < 12 ? ` Enter the cost under ${h.rest}.` : ""}` : null;
  const filled = rows.filter((r) => !isBlank(r)), empty = rows.length - filled.length;
  const t = totals(filled.map((r) => ({ ...r, amount_inr: Number(r.amount_inr) || 0 })));
  const [uplift, setUplift] = useState("0");
  const q = find.trim().toLowerCase();
  const shown = rows.map((r, i) => ({ r, i })).filter(({ r }) => (!filter || stateOf(r)) && (!q || [r.vendor_name, r.party, r.expense_head, r.remarks, planned(r)].some((x) => x?.toLowerCase().includes(q))));
  const vName = (id: string | null) => verticals.find((v) => v.id === id)?.name ?? "—", charged = (l: Pick<Line, "allocation" | "business_unit_id">) => (l.allocation === "vertical" ? vName(l.business_unit_id) : ALLOCATED_LABEL[l.allocation]);

  const edit = (id: number, patch: Partial<Row>) => { setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x))); setDirty(true); setDone(null); };
  const add = (r: Row[]) => { setRows((x) => [...x, ...r]); setDirty(true); setDone(null); };
  /** Next year's AOP of a line goes first, and the line stays with its cost of this year. An added expense without one leaves
   *  this year; its AOP for next year stays when that is closed here. */
  const nextOnly = (r: Row) => nextEdit && r.first && !!r.base && !isBlank(r);
  const remove = (r: Row) => { setRows((x) => (nextOnly(r) ? x.map((y) => (y.id === r.id ? { ...y, ...withoutNext(y) } : y)) : nextEdit || isBlank(r) ? x.filter((y) => y.id !== r.id) : x.map((y) => (y.id === r.id ? { ...y, base: null, first: false, added: null, ytd: "", rest: "", open: null } : y)))); setDirty(true); setDone(null); };
  const from = (r: Row) => thisYearOf(r, last)?.total ?? 0; // nothing spent this year: the department decides
  const fillable = rows.filter((r) => isBlank(r) && from(r) > 0).length;
  function fillRest() {
    const by = 1 + (Number(uplift) || 0) / 100;
    setRows((x) => x.map((r) => (isBlank(r) && from(r) > 0 ? { ...r, amount_inr: String(Math.round(from(r) * by)) } : r)));
    setDirty(true); setDone(null);
  }
  function onFile(list: FileRow[], note: string, { ytd, left }: { ytd: string | null; left: string | null }) {
    const same = left === h.rest.toLowerCase();
    setRows(track(fromFile(rows, list, year.rows, { ytd: !shut && ytd === h.ytd.toLowerCase(), left: same && last < 12 }), seen.submitted));
    setFind(""); setDirty(true); setDone(left && !same && last < 12 ? `${note} Its ${left === "jfm" ? "JFM" : left.replace(/\b[a-z]{3}\b/g, (m) => m[0].toUpperCase() + m.slice(1))} column was not used, because this sheet needs ${h.rest}.` : note); setTried(false); setErr(null);
  }

  async function call(body: object): Promise<{ version: number; year_version: number } | null> {
    try {
      const r = await fetch("/api/dept-costs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ department, fy, ...body }) });
      const j = await r.json().catch(() => ({}));
      // An expired session answers with the sign-in page, which also looks "ok".
      if (r.ok && j.ok) return j;
      setErr(j.error || (r.redirected ? "Your session has ended. Please sign in again in another tab, then return here to save." : "The request could not be completed. Please try again."));
    } catch { setErr("The request could not be completed. Please check your connection and try again."); }
    return null;
  }

  /** The first line that is not complete, in words. */
  function incomplete(): string | null {
    setTried(true); setErr(null);
    const bad = rows.findIndex((r) => problemOf(r));
    if (bad < 0) return null;
    setFind("");
    return `Line ${bad + 1}: ${problemOf(rows[bad])!.toLowerCase()}.`;
  }
  /** Next year's version after the save, or null when it was refused. */
  async function save(): Promise<number | null> {
    const bad = incomplete();
    if (bad) { setErr(bad); return null; }
    const now = parts(rows), next = nextEdit && asText(now).next !== saved.next, thisYear = yearEdit && asText(now).year !== saved.year;
    let v = version;
    if (next || thisYear) {
      const res = await call({ action: "save", version: version.next, lines: next ? now.next.lines : null, estimates: now.next.estimates, year: thisYear ? { fy: current, version: version.year, ...now.year } : null });
      if (!res) return null;
      v = { next: res.version, year: thisYear ? res.year_version : version.year };
      setSaved(asText(now)); setVersion(v);
    }
    setDirty(false);
    return v.next;
  }
  async function onSave() {
    setBusy("save");
    if ((await save()) !== null) { setDone(enters && filled.length ? "Draft saved." : "Changes saved."); setRevising(false); router.refresh(); }
    setBusy(null);
  }
  async function onSubmit() {
    setBusy("submit"); setErr(null);
    const v = dirty || version.next === 0 ? await save() : version.next;
    if (v !== null && (await call({ action: "submit", version: v }))) setAsk(null);
    // Refresh either way: a save may have landed even when the submit did not.
    router.refresh();
    setBusy(null);
  }
  async function decide(action: "hod_approve" | "approve" | "return" | "reopen") {
    if ((action === "return" || action === "reopen") && !note.trim()) return setErr(action === "return" ? "Please specify the changes required." : "Please state the reason for unfreezing.");
    setBusy(action); setErr(null);
    if (await call({ action, version: version.next, note: note.trim() || undefined })) setAsk(null);
    router.refresh();
    setBusy(null);
  }

  const st = statusOf(status, department, sheet?.loaded);
  return (
    <div className="space-y-4">
      <Card><CardBody className="py-4">
        <div className="flex items-start gap-x-8 gap-y-4 flex-wrap">
          <div className="min-w-[180px]">
            <h3 className="font-serif text-[18px] font-semibold text-ink">{name} · {fy} AOP</h3>
            {<span className={cn("pill mt-1.5 inline-block", st.pill)}>{filled.length || sheet ? st.label : "Not started"}</span>}
            {due}
          </div>
          {!hidden && <>
          <Stat label={h.next} value={filled.length ? C(t.total) : "Not entered"} note={filled.length && was.total > 0 ? `${pct(t.total, was.total)} against ${h.total}` : undefined} strong />
          <Stat label={h.total} value={C(was.total)} note={h.notes.total} />
          <Stat label={h.aop} value={was.aop > 0 ? C(was.aop) : fixed ? "None" : "Not imported"} />
          {!fixed && <Stat label={`Common cost, ${fy}`} value={C(t.common)} note={t.mid > 0 ? `Mid Office ${C(t.mid)}, Support ${C(t.common - t.mid)}` : undefined} />}
          {!fixed && !shared && <Stat label={`Direct to verticals, ${fy}`} value={C(t.vertical)} note={t.vertical > 0 ? "Shown in each vertical's AOP once saved" : undefined} />}
          </>}
        </div>
        {status === "submitted" && <p className="mt-3 text-[13px] text-ink-muted">Submitted by {sheet!.submitted_by_name}, {when(sheet!.submitted_at)}. {actor.kind === "hod" ? "On approval it is forwarded to Finance and the CFO." : absent ? `It waits for the ${head}, who has no login yet: the Owner creates one on Users & Roles. You may edit it now.` : revises ? `It is with the ${head} for approval and comes to you next. You may edit it now.` : `It is locked during review by the ${head}, after which it is forwarded to Finance and the CFO.`}</p>}
        {status === "hod_approved" && <p className="mt-3 text-[13px] text-ink-muted">Submitted by {sheet!.submitted_by_name}, {when(sheet!.submitted_at)}. {head && sheet!.hod_at && `Approved by the ${head}, ${sheet!.hod_by_name}, ${when(sheet!.hod_at)}. `}{actor.kind === "cfo" ? "You may edit it, send it back or approve it. On approval it is included in the P&L and frozen." : actor.kind === "finance" ? "You may edit it or send it back." : "It is locked while Finance and the CFO review it."}</p>}
        {hidden && <p className="mt-3 text-[13px] text-ink-muted">{h.next} is displayed once {opensWhen(department)} it.</p>}
        {status === "approved" && <p className="mt-3 text-[13px] text-ink-muted">{head && sheet!.hod_at && `Approved by the ${head}, ${sheet!.hod_by_name}, ${when(sheet!.hod_at)}. `}{sheet!.loaded ? `Imported from Excel by ${sheet!.submitted_by_name}, ${when(sheet!.submitted_at)}. To correct it, import the file again from All departments.` : `Final approval by ${sheet!.reviewed_by_name}, ${when(sheet!.reviewed_at)}.`} {fixed ? "It is included in the vertical's P&L." : shared ? "It is distributed through the Allocation Rules." : "Direct cost is included in the respective vertical's P&L; common cost is distributed through the Allocation Rules."}</p>}
        {!hidden && (sheet?.edited_at || review) && <p className="mt-2 text-[13px] text-ink">{sheet?.edited_at ? <><b>Changed during review</b> by {sheet.edited_by_name}, {when(sheet.edited_at)}. </> : !!n?.all && <><b>Not saved yet</b>. </>}{n ? n.all ? `Submitted ${fine(sumOf(before!))}, now ${fine(t.total)}: ${countText(n)}.` : "Every line is as it was submitted." : sheet!.submitted_inr != null && `The earlier amount was ${fine(Number(sheet!.submitted_inr))}.`}</p>}
        {status === "returned" && <div className="mt-3 rounded-lg border border-edred/30 bg-edred/[0.06] px-4 py-2.5 text-[13px] text-ink"><b>{sheet!.reviewed_by_name} returned this for revision:</b> {sheet!.note}</div>}

        {!canEdit && (returns || changes || revises || reopens) && (
          <div className="mt-4 flex gap-2 flex-wrap">
            {decides && <Btn main onClick={() => { setAsk(actor.kind === "hod" ? "hod_approve" : "approve"); setErr(null); }}>{actor.kind === "hod" ? "Approve" : "Approve and freeze"}</Btn>}
            {returns && <Btn onClick={() => { setAsk("return"); setNote(""); setErr(null); }}>Send back to {enteredBy(department)}</Btn>}
            {(changes || revises) && <Btn onClick={() => { setRevising(true); setAsk(null); setErr(null); setDone(null); }}>{revises ? "Edit costs" : `Edit ${current}`}</Btn>}
            {reopens && <Btn onClick={() => { setAsk("reopen"); setNote(""); setErr(null); }}>Unfreeze {h.next}</Btn>}
            {returns && actor.kind === "finance" && <span className="self-center text-[12.5px] text-ink-subtle">The CFO gives the final approval.</span>}
          </div>
        )}

        {ask && (
          <div className="mt-4 rounded-xl border border-navy/25 bg-navy/[0.04] p-4">
            <p className="text-[13.5px] font-semibold text-ink">
              {ask === "submit" && `Submit ${filled.length} line${filled.length === 1 ? "" : "s"} totalling ${fine(t.total)} ${self ? "for approval" : `to the ${next}`}?${actor.kind === "dept" ? " It cannot be edited unless it is returned." : head && next === "CFO" ? ` The ${head} has no login yet, so the CFO approves it directly.` : ""}${empty ? ` ${empty} line${empty === 1 ? " has" : "s have"} no ${h.next} and will not be carried forward.` : ""}`}
              {ask === "hod_approve" && `Approve ${fine(t.total)} for ${name}? It will be forwarded to Finance and the CFO for final approval.`}
              {ask === "approve" && `Approve ${fine(t.total)} for ${name}? ${fixed ? "It will be charged to this vertical." : shared ? "It will be distributed through allocation." : `${fine(t.vertical)} will be charged to the selected verticals and ${fine(t.common)} distributed through allocation.`}`}
              {ask === "return" && `Send ${name} back to ${enteredBy(department)}? State the changes required; your note is shown at the top of the sheet.`}
              {ask === "reopen" && "Once unfrozen, this cost is excluded from the P&L until it is approved again. State the reason."}
            </p>
            {(ask === "return" || ask === "reopen") && <textarea autoFocus aria-label="Reason" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} rows={2} className={cn(field, "mt-3")} />}
            <div className="mt-3 flex gap-2">
              <Btn main busy={!!busy} onClick={() => (ask === "submit" ? onSubmit() : decide(ask))}>{busy ? "Working…" : { submit: submitLabel, hod_approve: "Approve", approve: "Approve and freeze", return: "Send back", reopen: "Unfreeze" }[ask]}</Btn>
              <Btn onClick={() => setAsk(null)}>Cancel</Btn>
            </div>
          </div>
        )}
        {err && <div className="mt-3"><Notice ok={false}>{err}</Notice></div>}
        {done && <div className="mt-3"><Notice ok>{done}</Notice></div>}
      </CardBody></Card>

      <Card><CardBody className="p-0">
        {canEdit && (
          <div className="flex items-center gap-2 flex-wrap px-5 py-3.5 border-b border-[var(--border)]">
            <Btn onClick={() => { setFind(""); add([blank(department)]); }}>Add expense</Btn>
            {enters && <UploadSheet department={department} onRows={onFile} onError={setErr} />}
            {!nextEdit && <span className="text-[12.5px] text-ink-muted">Change a vendor name in {current}, or add an expense that was not in its AOP.</span>}
            {nextEdit && fillable > 0 && (
              <span className="flex items-center gap-1.5 text-[12.5px] text-ink-muted">
                <Btn onClick={fillRest}>Fill {fillable} empty line{fillable === 1 ? "" : "s"} from {h.total}</Btn>
                plus <input aria-label="Increase in percent" inputMode="numeric" value={uplift} onChange={(e) => setUplift(e.target.value.replace(/[^0-9.]/g, "").slice(0, 5))} className={cn(field, "w-14 text-right font-mono")} />%
              </span>
            )}
            <div className="flex-1" />
            {dirty && <span className="text-[12.5px] text-gold font-semibold">Unsaved changes</span>}
            {!enters && <Btn busy={!!busy} onClick={() => { setRows(load()); setDirty(false); setTried(false); setErr(null); setRevising(false); }}>Cancel</Btn>}
            <Btn main={!enters} busy={!!busy || !dirty || (revises && !filled.length)} onClick={onSave}>{busy === "save" ? "Saving…" : enters ? "Save draft" : "Save changes"}</Btn>
            {enters && <Btn main busy={!!busy || !filled.length} onClick={() => { const bad = incomplete(); if (bad) setErr(bad); else setAsk("submit"); }}>{submitLabel}</Btn>}
          </div>
        )}
        {(rows.length > 12 || review) && (
          <div className="flex flex-wrap items-center gap-3 border-b border-[var(--border)] px-5 py-2.5">
            {review && <Choice label="Lines" value={filter ? "changed" : "all"} options={[{ id: "all", label: "All lines" }, { id: "changed", label: `Changed (${n!.all})` }]} onChange={(v) => setChangedOnly(v === "changed")} />}
            {rows.length > 12 && <input type="search" aria-label="Find a line" placeholder="Find a vendor or expense" value={find} onChange={(e) => setFind(e.target.value)} className={cn(field, "max-w-[280px] py-1.5")} />}
            <span className="text-[12.5px] text-ink-subtle">{q || filter ? `${shown.length} of ${rows.length} lines` : `${rows.length} lines`}{nextEdit && empty > 0 && !filter ? `, ${empty} without ${h.next}. Leave it blank for a cost that will not continue.` : ""}</span>
          </div>
        )}
        {!rows.length ? (
          <div className="px-6 py-14 text-center">
            <p className="text-[15px] font-semibold text-ink">{hidden ? (status === "submitted" ? `Pending with the ${head}` : `${unitOf(department) ? "The Business Head" : name} has not submitted this cost`) : "No vendors added"}</p>
            <p className="mt-1.5 text-[13px] text-ink-subtle">{enters ? "Add an expense, or use Upload Excel. Use Download Excel for the template." : `No cost is recorded for ${current}.`}</p>
          </div>
        ) : (
          <div className="max-h-[72vh] overflow-auto">
            <table className="fm-table fm-sheet" style={{ minWidth: nextEdit ? 1270 : slim ? 1090 : 1120 }}>
              <thead><tr>
                {[["Vendor Name"], ["Expenses Head"], ["Charged To"], ["Nature of Expenses"]].map(([x], i) => <th key={x} className={i ? undefined : "pin"} style={{ minWidth: (slim ? [180, 118, 122, 104] : [190, 125, 130, 115])[i] }}>{x}{!i && <Sub>Amounts in {unitName(cur)}</Sub>}</th>)}
                <th className="r aop"><span className="whitespace-nowrap">{h.aop}</span><Sub>Full year</Sub></th><th className="r" style={canEdit ? { minWidth: slim ? 95 : 100 } : undefined}>{h.ytd}<Sub>{h.notes.ytd}</Sub></th><th className="r" style={canEdit && last < 12 ? { minWidth: slim ? 95 : 110 } : undefined}>{h.rest}<Sub>{nextEdit && last < 12 ? "Your figure, or the estimate" : h.notes.rest}</Sub></th><th className="r full"><span className="whitespace-nowrap">{h.total}</span><Sub>{h.notes.total}</Sub></th>
                <th className="r plan" style={{ minWidth: nextEdit ? 125 : slim ? 88 : 105 }}><span className="whitespace-nowrap">{h.next}</span><Sub>{h.notes.next}</Sub></th><th className="r" style={{ minWidth: slim ? 88 : 105 }}>{h.up}<Sub>{h.notes.up}</Sub></th>{canEdit && <th style={{ width: 28 }} />}
              </tr></thead>
              <tbody>
                {shown.map(({ r, i }) => {
                  const need = tried && canEdit ? problemOf(r) : null, mark = (on: boolean) => (need && on ? "border-edred" : "");
                  const b = thisYearOf(r, last), own = isOwn(r), another = !!r.base && !sameName(r.party, r.vendor_name), renamed = r.first && !!r.base && !sameName(r.party, planned(r));
                  // The fields belong to next year's AOP. An expense added this year has them too, until it has an AOP that is closed.
                  const fields = nextEdit || (yearEdit && own && isBlank(r)), typing = r.base ? canEdit && !!r.open : fields;
                  const vendor = r.open?.from === "year" ? r.party : r.vendor_name, removable = r.base ? (nextEdit && !isBlank(r)) || (own && yearEdit) : nextEdit || (yearEdit && isBlank(r));
                  const state = before ? stateOf(r) : null, d = state ? diffOf(r) : {};
                  return (
                    <tr key={r.id}>
                      <td className={cn("pin", state && BAR)}>
                        <div className="flex items-start gap-2">
                          <span className="w-5 shrink-0 pt-px text-right text-[12px] text-ink-subtle">{i + 1}</span>
                          <div className="min-w-0 flex-1">
                            {typing
                              ? <input aria-label={`Vendor, line ${i + 1}`} list="dc-vendors" placeholder="Vendor name" maxLength={200} autoFocus={!!r.open || (!r.base && !r.vendor_name)} value={vendor} onChange={(e) => edit(r.id, typeVendor(r, e.target.value))} className={cn(field, "py-1.5", mark(!vendor.trim()))} />
                              : <div className="text-[13px] font-semibold leading-snug text-ink">{r.vendor_name}</div>}
                            {typing && r.open && (nextEdit && yearEdit && r.first
                              ? <select aria-label={`The new vendor applies, line ${i + 1}`} value={r.open.from} onChange={(e) => edit(r.id, typeVendor(r, vendor, e.target.value as "year" | "next"))} className="mt-1 w-full rounded-md border border-[var(--border)] bg-card px-1 py-1 text-[12px] text-ink outline-none focus:border-navy"><option value="year">From {current}</option><option value="next">From {fy}</option></select>
                              : <div className="mt-0.5 text-[12px] text-ink-subtle">From {r.open.from === "year" ? current : fy}</div>)}
                            {another && <div className="mt-0.5 text-[12px] leading-snug text-ink-subtle">{current}: {r.party}</div>}
                            {renamed && <div className="mt-0.5 text-[12px] leading-snug text-ink-subtle">Earlier: {planned(r)}</div>}
                            {r.base?.added && r.first && <div className="mt-0.5 text-[12px] leading-snug text-ink-subtle">Added in {current}</div>}
                            {state === "added" ? <Sent>Added after submission</Sent> : d.vendor && <Sent>Submitted: {d.vendor}</Sent>}
                            {canEdit && r.base && (nextEdit || r.first) && (r.open
                              ? <button type="button" aria-label={`Keep the earlier vendor, line ${i + 1}`} onClick={() => edit(r.id, keepVendor(r, yearEdit, nextEdit))} className="text-[12px] font-semibold text-navy hover:underline">Keep earlier vendor</button>
                              : <button type="button" aria-label={`Change vendor, line ${i + 1}`} onClick={() => setRows((x) => x.map((y) => (y.id === r.id ? { ...y, ...openVendor(y, yearEdit, nextEdit) } : y)))} className="text-[12px] font-semibold text-navy hover:underline">Change vendor</button>)}
                            {nextEdit && state && state !== "added" && <button type="button" aria-label={`Restore the submitted line, line ${i + 1}`} onClick={() => edit(r.id, putBack(r))} className="block text-[12px] font-semibold text-navy hover:underline">Restore as submitted</button>}
                          </div>
                        </div>
                      </td>
                      {fields ? (
                        <>
                          <td><input aria-label={`Expenses head, line ${i + 1}`} list="dc-heads" placeholder="Expenses head" maxLength={200} value={r.expense_head} title={r.expense_head} onChange={(e) => edit(r.id, { expense_head: e.target.value })} className={cn(field, "px-2 py-1.5 text-[12.5px]", mark(!r.expense_head.trim()))} />{d.head && <Sent>Submitted: {d.head}</Sent>}</td>
                          {fixed ? <td className="text-[13px] text-ink-muted">{vName(fixed.business_unit_id)}</td> : <td><ChargeTo compact label={`Charged to, line ${i + 1}`} row={r} verticals={shared ? [] : verticals} onChange={(p) => edit(r.id, p)} />{d.charge && <Sent>Submitted: {charged(d.charge)}</Sent>}</td>}
                          <td><input aria-label={`Nature of expenses, line ${i + 1}`} value={r.remarks ?? ""} maxLength={500} title={r.remarks ?? undefined} onChange={(e) => edit(r.id, { remarks: e.target.value || null })} className={cn(field, "px-2 py-1.5 text-[12.5px]")} />{d.remarks !== undefined && <Sent>Submitted: {d.remarks || "blank"}</Sent>}</td>
                        </>
                      ) : (
                        <><td className="text-[13px] text-ink-muted">{r.expense_head}{d.head && <Sent>Submitted: {d.head}</Sent>}</td><td className="text-[13px] text-ink-muted">{charged(r)}{d.charge && <Sent>Submitted: {charged(d.charge)}</Sent>}</td><td className="text-[12.5px] text-ink-muted">{r.remarks}{d.remarks !== undefined && <Sent>Submitted: {d.remarks || "blank"}</Sent>}</td></>
                      )}
                      <td className="r aop text-ink">{b?.aop != null ? num(b.aop) : "—"}</td>
                      <td className="r text-ink-muted" title={yearEdit && own && shut ? shut : undefined}>{yearEdit && own && !shut
                        ? <Amount label={`${h.ytd}, line ${i + 1}`} title={`The actual ${h.notes.ytd}. It is spread over the months that are not frozen.`} value={r.ytd} onChange={(v) => edit(r.id, typeCost(r, { ytd: v }))} className={mark(!nextEdit && !inYear(r))} />
                        : b ? num(b.ytd) : "—"}</td>
                      <td className="r text-ink-subtle">{last < 12 && (own ? yearEdit : nextEdit && b)
                        ? <Amount label={`${h.rest}, line ${i + 1}`} estimate={b?.auto ?? 0} title={r.rest ? `Estimate: ${fine(b?.auto ?? 0)}. Clear to use it.` : "Estimate. Enter your own figure to replace it."} value={r.rest} onChange={(v) => edit(r.id, typeCost(r, { rest: v }))} className={mark(!nextEdit && !inYear(r))} />
                        : !b ? "—" : <>{r.rest ? <span className="text-ink">{num(b.rest)}</span> : num(b.rest)}{r.rest && <Sub>Entered</Sub>}</>}</td><td className="r full font-semibold text-ink">{b ? num(b.total) : "—"}</td>
                      <td className="r plan">{nextEdit
                        ? <Amount label={`${h.next}, line ${i + 1}`} value={r.amount_inr} onChange={(v) => edit(r.id, { amount_inr: v })} className={mark(isBlank(r) && !inYear(r))} />
                        : <b className="text-navy">{isBlank(r) ? "—" : num(Number(r.amount_inr))}</b>}{d.amount !== undefined ? <Sent>Submitted {num(d.amount)}</Sent> : state === "removed" && <Sent>Removed, submitted {num(r.was!.amount_inr)}</Sent>}</td>
                      <td className="r">{isBlank(r) ? <span className="text-ink-subtle">—</span> : <Increase now={Number(r.amount_inr) || 0} was={b?.total ?? 0} fresh={!r.base} show={num} />}</td>
                      {canEdit && <td>{removable && <button aria-label={`Remove line ${i + 1}`} title={nextOnly(r) ? `Remove from ${h.next}` : "Remove"} onClick={() => remove(r)} className="px-2 py-1 text-[15px] text-ink-subtle hover:text-edred">×</button>}</td>}
                    </tr>
                  );
                })}
                {!q && gone.map((w, i) => (
                  <tr key={`gone-${i}`} className="text-ink-subtle">
                    <td className={cn("pin", BAR)}><div className="pl-7"><s className="text-[13px] font-semibold">{w.vendor_name}</s><Sent>Removed after submission</Sent>{nextEdit && <button type="button" aria-label={`Restore ${w.vendor_name}`} onClick={() => add([rowFor(w, rows, year.rows)])} className="text-[12px] font-semibold text-navy hover:underline">Restore as submitted</button>}</div></td>
                    <td className="text-[13px]"><s>{w.expense_head}</s></td><td className="text-[13px]"><s>{charged(w)}</s></td><td className="text-[12.5px]"><s>{w.remarks}</s></td>
                    <td className="r aop">—</td><td className="r">—</td><td className="r">—</td><td className="r full">—</td><td className="r plan">—<Sent>Submitted {num(w.amount_inr)}</Sent></td><td className="r">—</td>{canEdit && <td />}
                  </tr>
                ))}
              </tbody>
              <tfoot><tr>
                <td className="pin text-[13px] text-ink">Total{q || filter ? ", all lines" : ""}</td><td /><td /><td />
                <td className="r aop">{num(was.aop)}</td><td className="r">{num(was.ytd)}</td><td className="r">{num(was.rest)}</td><td className="r full">{num(was.total)}</td>
                <td className="r plan">{filled.length ? num(t.total) : "—"}</td><td className="r">{filled.length ? <Increase now={t.total} was={was.total} show={num} /> : "—"}</td>{canEdit && <td />}
              </tr></tfoot>
            </table>
            {canEdit && <><datalist id="dc-vendors">{[...new Set(year.rows.map((l) => l.vendor_name))].map((v) => <option key={v} value={v} />)}</datalist><datalist id="dc-heads">{[...new Set([...year.rows.map((l) => l.expense_head), ...EXPENSE_HEADS])].map((v) => <option key={v} value={v} />)}</datalist></>}
          </div>
        )}
      </CardBody></Card>
    </div>
  );
}

const sumOf = (l: Pick<Line, "amount_inr">[]) => l.reduce((s, x) => s + x.amount_inr, 0);
/** A line that is not as submitted: a bar at its left edge, and what was submitted in small below. */
const BAR = "!shadow-[inset_3px_0_0_var(--navy-3),inset_0_-1px_0_var(--border-2)]"; // the table draws the line of the row there
const Sent = ({ children }: { children: React.ReactNode }) => <span className="mt-0.5 block text-[12px] font-medium leading-snug text-ink-muted">{children}</span>;
/** An amount in rupees, or an empty cell. It reads in the unit of the header. While it is edited the rupees are there in full
 *  and get their commas as they are typed; 35 L and 2.5 cr are understood as well. */
export function Amount({ label, value, estimate, title = IN_RUPEES, className, onChange }: { label: string; value: string; /** What holds while the cell is empty. */ estimate?: number; title?: string; className?: string; onChange: (v: string) => void }) {
  const cur = useCurrency(), [editing, setEditing] = useState(false), [text, setText] = useState<string | null>(null), bad = text !== null && readCell(text) === null; // what is typed, once it has a unit
  const full = (v: string) => (v === "" || v.endsWith(".") ? v : grouped(v)), show = (v: string) => (editing ? full(v) : v === "" ? "" : fieldAmount(Number(v), cur));
  return (
    <span className="relative block">
      <input aria-label={label} aria-invalid={bad || undefined} inputMode="decimal" autoComplete="off" placeholder={estimate ? show(String(Math.round(estimate))) : "0"} title={title} value={text ?? show(value)}
        onFocus={(e) => { const box = e.currentTarget, whole = full(value); setEditing(true); requestAnimationFrame(() => box.value === whole && box.select()); }} onBlur={() => { setText(null); setEditing(false); }}
        onChange={(e) => { const raw = e.target.value, v = readCell(raw); setText(/[a-z]/i.test(raw) ? raw : null); if (v !== null) onChange(v); }} className={cn(field, "px-2 py-1.5 text-right font-mono", bad && "border-edred", className)} />
      {editing && <TypedAs value={bad ? null : Number(value)} />}
    </span>
  );
}
const Sub = ({ children }: { children: React.ReactNode }) => <span className="block text-[12px] font-medium text-ink-subtle">{children}</span>;
/** "+8.0%" */
export const pct = (now: number, was: number) => { const p = ((now - was) / was) * 100; return `${p < 0 ? "−" : "+"}${Math.abs(p).toFixed(1)}%`; };
/** The change on the year before, as an amount and a percentage. More cost is red, less is green. */
export function Increase({ now, was, fresh, show }: { now: number; was: number; /** Not on this year's sheet at all. */ fresh?: boolean; show: (v: number) => string }) {
  const d = now - was;
  return <span className={Math.round(d) > 0 ? "text-edred" : Math.round(d) < 0 ? "text-edgreen" : "text-ink-subtle"}>{Math.round(d) === 0 ? "0" : `${d > 0 ? "+" : "−"}${show(Math.abs(d))}`}<span className="block text-[12px]">{was > 0 ? pct(now, was) : fresh ? "New" : ""}</span></span>;
}

type Charge = Pick<Line, "allocation" | "business_unit_id">;
export function ChargeTo({ compact, label, row, verticals, onChange }: { compact?: boolean; label: string; row: Charge; verticals: Vertical[]; onChange: (p: Charge) => void }) {
  return (
    <select aria-label={label} value={row.allocation === "vertical" ? row.business_unit_id ?? "" : row.allocation} onChange={(e) => onChange(e.target.value in ALLOCATED_LABEL ? { allocation: e.target.value as Allocation, business_unit_id: null } : { allocation: "vertical", business_unit_id: e.target.value })} className={cn(field, compact && "px-1.5 py-1.5 text-[12.5px]")}>
      <optgroup label="Allocated"><option value="common">{ALLOCATED_LABEL.common}</option><option value="mid">{ALLOCATED_LABEL.mid}</option></optgroup>
      {verticals.length > 0 && <optgroup label="Direct to one vertical">{verticals.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</optgroup>}
    </select>
  );
}
/** "1250000.5" → "12,50,000.5" while typing. */
function grouped(v: string) {
  const [a, b] = v.split(".");
  return (a ? Number(a).toLocaleString("en-IN") : "0") + (b === undefined ? "" : `.${b}`);
}
export function Stat({ label, value, note, strong }: { label: string; value: string; note?: string; strong?: boolean }) {
  return <div><div className="text-[12.5px] font-semibold text-ink-subtle">{label}</div><div className={cn("mt-1 font-mono tabular font-bold", strong ? "text-[20px] text-navy" : "text-[16px] text-ink")}>{value}</div>{note && <div className="text-[12.5px] text-ink-subtle">{note}</div>}</div>;
}
export function Btn({ main, busy, onClick, children }: { main?: boolean; busy?: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" disabled={busy} onClick={onClick} className={cn("px-3.5 py-2 rounded-lg text-[12.5px] font-semibold transition disabled:opacity-50", main ? "bg-navy text-white hover:brightness-110" : "border border-[var(--border)] bg-card text-ink-muted hover:text-navy hover:border-navy")}>{children}</button>;
}
