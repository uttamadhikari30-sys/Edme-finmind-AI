"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ALLOCATED_LABEL, canEnter, canRevise, deptLabel, EXPENSE_HEADS, headOf, isHidden, lineProblem, totals, type Actor, type DeptId, type Line, type Sheet, type StoredLine, type Vertical, type Allocation } from "@/lib/dept-costs/model";
import { headings, sheetRows, sumYear, vendorBefore, type SheetRow, type YearRow } from "@/lib/dept-costs/one-sheet";
import { Notice, statusOf, when } from "@/components/dept-costs/dept-costs-client";
import { useUnsaved } from "@/lib/ui/unsaved";
import UploadSheet from "@/components/dept-costs/upload-sheet";
import type { FileRow } from "@/lib/dept-costs/read-sheet";

/** `amount_inr` is what is typed, `rest` what is typed for the months left (empty = the estimate). `open` = the vendor name is being changed. */
type Row = Omit<SheetRow, "amount_inr"> & { amount_inr: string; rest: string; open: boolean; id: number };
let seq = 0;
const toRow = ({ amount_inr, left, ...l }: SheetRow): Row => ({ ...l, amount_inr: amount_inr === null ? "" : String(amount_inr), rest: l.first && l.base?.entered != null ? String(l.base.entered) : "", open: false, id: ++seq });
const blank = (): Row => ({ vendor_name: "", expense_head: "", amount_inr: "", rest: "", allocation: "common", business_unit_id: null, remarks: null, base: null, first: false, open: false, id: ++seq });
/** This year's figures of a row, with what is typed for the months left. */
const thisYearOf = (r: Row): YearRow | null => {
  if (!r.first || !r.base) return null;
  const rest = r.rest.trim() === "" ? r.base.auto : Number(r.rest) || 0;
  return { ...r.base, rest, total: r.base.ytd + rest };
};
const isBlank = (r: Row) => r.amount_inr.trim() === "";
const edited = (r: Row) => !r.base || (["vendor_name", "expense_head", "allocation", "business_unit_id", "remarks"] as const).some((k) => (r[k] ?? "").toString().trim() !== (r.base![k] ?? "").toString().trim());
/** A line of this year left without an AOP is not carried into next year; every other line has to be complete. */
const problemOf = (r: Row) => (isBlank(r) && r.first && !edited(r) ? null : lineProblem(r));
export const rs = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
export const field = "w-full rounded-md border border-[var(--border)] bg-card px-2.5 py-2 text-[13px] text-ink focus:border-navy outline-none";

/** One department's costs: this year beside next year's AOP, which it enters here, then its head's approval and the CFO's. */
export default function CostSheet({ actor, department, current, fy, sheet, lines, year, verticals, onDirty, due }: {
  actor: Actor; department: DeptId; current: string; fy: string; sheet?: Sheet; lines: StoredLine[]; year: { rows: YearRow[]; last: number };
  verticals: Vertical[]; onDirty: (d: boolean) => void; due?: React.ReactNode;
}) {
  const router = useRouter();
  const status = sheet?.status ?? "draft";
  const enters = canEnter(actor, department) && (status === "draft" || status === "returned");
  const revises = canRevise(actor, status);
  const [revising, setRevising] = useState(false);
  const canEdit = enters || (revises && revising);
  const head = headOf(department);
  const hidden = !!sheet && isHidden(actor, department, status);
  const next = head ?? "CFO";
  // Whose decision it is now.
  const decides = ((status === "submitted" && actor.kind === "hod") || (status === "hod_approved" && actor.kind === "cfo"));
  const returns = decides || (status === "hod_approved" && actor.kind === "finance");
  // The version these rows came from. Saving moves it on; if anyone else saves
  // first, the database refuses ours instead of overwriting theirs.
  const [version, setVersion] = useState(sheet?.version ?? 0);
  const [rows, setRows] = useState<Row[]>(() => sheetRows(year.rows, lines).map(toRow));
  const [dirty, setDirtyState] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [ask, setAsk] = useState<"return" | "reopen" | "hod_approve" | "approve" | "submit" | null>(null);
  const [note, setNote] = useState("");

  const setDirty = (d: boolean) => { setDirtyState(d); onDirty(d); };
  useUnsaved(dirty);

  const [find, setFind] = useState("");
  const h = headings(current, fy, year.last), was = useMemo(() => sumYear(rows.map(thisYearOf).filter((r): r is YearRow => !!r)), [rows]);
  const filled = rows.filter((r) => !isBlank(r)), empty = rows.length - filled.length;
  const t = totals(filled.map((r) => ({ ...r, amount_inr: Number(r.amount_inr) || 0 })));
  const [uplift, setUplift] = useState("0");
  const q = find.trim().toLowerCase();
  const shown = rows.map((r, i) => ({ r, i })).filter(({ r }) => !q || [r.vendor_name, r.expense_head, r.remarks, r.base?.vendor_name].some((x) => x?.toLowerCase().includes(q)));
  const vName = (id: string | null) => verticals.find((v) => v.id === id)?.name ?? "—";

  const edit = (id: number, patch: Partial<Row>) => { setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x))); setDirty(true); setDone(null); };
  const add = (r: Row[]) => { setRows((x) => [...x, ...r]); setDirty(true); setDone(null); };
  const from = (r: Row) => thisYearOf(r)?.total ?? 0; // nothing spent this year: the department decides
  const fillable = rows.filter((r) => isBlank(r) && from(r) > 0).length;
  function fillRest() {
    const by = 1 + (Number(uplift) || 0) / 100;
    setRows((x) => x.map((r) => (isBlank(r) && from(r) > 0 ? { ...r, amount_inr: String(Math.round(from(r) * by)) } : r)));
    setDirty(true); setDone(null);
  }
  function fromFile(list: FileRow[], note: string, leftHead: string | null) {
    // Lines that continue one of this year's stay on its row, whatever they are called now.
    // The file also carries our estimates: only a figure that differs is the department's own.
    const typed = new Map(rows.filter((r) => r.first && r.base).map((r) => [r.base!.key, r.rest])), same = leftHead === h.rest.toLowerCase();
    setRows(sheetRows(year.rows, list.map(({ amounts, ...l }) => ({ ...l, amount_inr: amounts[0] }))).map((s) => {
      const r = toRow(s), b = s.first ? s.base : null;
      if (b) r.rest = !same || s.left === undefined ? typed.get(b.key) ?? "" : s.left === null || Math.abs(s.left - b.auto) < 1 ? "" : String(s.left);
      return r;
    }));
    setFind(""); setDirty(true); setDone(leftHead && !same && year.last < 12 ? `${note} Its ${leftHead === "jfm" ? "JFM" : leftHead.replace(/\b[a-z]{3}\b/g, (m) => m[0].toUpperCase() + m.slice(1))} column was not used, because this sheet needs ${h.rest}.` : note); setTried(false); setErr(null);
  }

  async function call(body: object): Promise<{ version: number } | null> {
    try {
      const r = await fetch("/api/dept-costs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ department, fy, ...body }) });
      const j = await r.json().catch(() => ({}));
      // An expired session answers with the sign-in page, which also looks "ok".
      if (r.ok && j.ok) return j;
      setErr(j.error || (r.redirected ? "Your session has ended. Please sign in again in another tab, then return here to save." : "The request could not be completed. Please try again."));
    } catch { setErr("The request could not be completed. Please check your connection and try again."); }
    return null;
  }

  async function save(): Promise<number | null> {
    setTried(true); setErr(null);
    const bad = rows.findIndex((r) => problemOf(r));
    if (bad >= 0) { setFind(""); setErr(`Line ${bad + 1}: ${problemOf(rows[bad])!.toLowerCase()}.`); return null; }
    const res = await call({ action: "save", version, estimates: rows.filter((r) => r.first && r.base && r.rest.trim() !== "").map((r) => ({ key: r.base!.key, from_month: year.last + 1, amount_inr: Number(r.rest) || 0 })), lines: filled.map(({ id: _id, base: _b, first: _f, open: _o, rest: _r, ...r }) => ({ ...r, amount_inr: Number(r.amount_inr), business_unit_id: r.allocation === "vertical" ? r.business_unit_id : null })) });
    if (!res) return null;
    setDirty(false);
    setVersion(res.version);
    return res.version;
  }
  async function onSave() {
    setBusy("save");
    if ((await save()) !== null) { setDone(enters ? "Draft saved." : "Changes saved."); setRevising(false); router.refresh(); }
    setBusy(null);
  }
  async function onSubmit() {
    setBusy("submit"); setErr(null);
    const v = dirty || version === 0 ? await save() : version;
    if (v !== null && (await call({ action: "submit", version: v }))) setAsk(null);
    // Refresh either way: a save may have landed even when the submit did not.
    router.refresh();
    setBusy(null);
  }
  async function decide(action: "hod_approve" | "approve" | "return" | "reopen") {
    if ((action === "return" || action === "reopen") && !note.trim()) return setErr(action === "return" ? "Please specify the changes required." : "Please state the reason for unfreezing.");
    setBusy(action); setErr(null);
    if (await call({ action, version, note: note.trim() || undefined })) setAsk(null);
    router.refresh();
    setBusy(null);
  }

  const st = statusOf(status, department, sheet?.loaded);
  return (
    <div className="space-y-4">
      <Card><CardBody className="py-4">
        <div className="flex items-start gap-x-8 gap-y-4 flex-wrap">
          <div className="min-w-[180px]">
            <h3 className="font-serif text-[18px] font-bold text-navy">{deptLabel(department)} · {fy} AOP</h3>
            {<span className={cn("pill mt-1.5 inline-block", st.pill)}>{filled.length || sheet ? st.label : "Not started"}</span>}
            {due}
          </div>
          {!hidden && <>
          <Stat label={h.next} value={filled.length ? rs(t.total) : "Not entered"} note={filled.length && was.total > 0 ? `${pct(t.total, was.total)} against ${h.total}` : undefined} strong />
          <Stat label={h.total} value={rs(was.total)} note={h.notes.total} />
          <Stat label={h.aop} value={was.aop > 0 ? rs(was.aop) : "Not imported"} />
          <Stat label={`Common cost, ${fy}`} value={rs(t.common)} note={t.mid > 0 ? `Mid Office ${rs(t.mid)}, Support ${rs(t.common - t.mid)}` : undefined} />
          <Stat label={`Direct to verticals, ${fy}`} value={rs(t.vertical)} note={t.vertical > 0 ? "Shown in each vertical's AOP once saved" : undefined} />
          </>}
        </div>
        {status === "submitted" && <p className="mt-3 text-[13px] text-ink-muted">Submitted by {sheet!.submitted_by_name}, {when(sheet!.submitted_at)}. {actor.kind === "hod" ? "On approval it is forwarded to Finance and the CFO." : `It is locked during review by the ${head}, after which it is forwarded to Finance and the CFO.`}</p>}
        {status === "hod_approved" && <p className="mt-3 text-[13px] text-ink-muted">Submitted by {sheet!.submitted_by_name}, {when(sheet!.submitted_at)}. {sheet!.hod_at && `Approved by the ${head}, ${sheet!.hod_by_name}, ${when(sheet!.hod_at)}. `}{actor.kind === "cfo" ? "You may edit it, return it or approve it. On approval it is included in the P&L and frozen." : actor.kind === "finance" ? "You may edit it or return it for revision." : "It is locked while Finance and the CFO review it."}</p>}
        {hidden && <p className="mt-3 text-[13px] text-ink-muted">{h.next} is displayed once the {head ?? "department"} {head ? "approves" : "submits"} it.</p>}
        {status === "approved" && <p className="mt-3 text-[13px] text-ink-muted">{sheet!.hod_at && `Approved by the ${head}, ${sheet!.hod_by_name}, ${when(sheet!.hod_at)}. `}{sheet!.loaded ? `Imported from Excel by ${sheet!.submitted_by_name}, ${when(sheet!.submitted_at)}. To correct it, import the file again from All departments.` : `Final approval by ${sheet!.reviewed_by_name}, ${when(sheet!.reviewed_at)}.`} Direct cost is included in the respective vertical&apos;s P&amp;L; common cost is distributed through the Allocation Rules.</p>}
        {!hidden && sheet?.edited_at && <p className="mt-2 text-[13px] text-ink"><b>Changed during review</b> by {sheet.edited_by_name}, {when(sheet.edited_at)}.{sheet.submitted_inr != null && ` The earlier amount was ${rs(Number(sheet.submitted_inr))}.`}</p>}
        {status === "returned" && <div className="mt-3 rounded-lg border border-edred/30 bg-edred/[0.06] px-4 py-2.5 text-[13px] text-ink"><b>{sheet!.reviewed_by_name} returned this for revision:</b> {sheet!.note}</div>}

        {returns && !revising && (
          <div className="mt-4 flex gap-2 flex-wrap">
            {decides && <Btn main onClick={() => { setAsk(actor.kind === "hod" ? "hod_approve" : "approve"); setErr(null); }}>{actor.kind === "hod" ? "Approve" : "Approve and freeze"}</Btn>}
            <Btn onClick={() => { setAsk("return"); setNote(""); setErr(null); }}>Return for revision</Btn>
            {revises && <Btn onClick={() => { setRevising(true); setAsk(null); setErr(null); setDone(null); }}>Edit costs</Btn>}
            {actor.kind === "finance" && <span className="self-center text-[12.5px] text-ink-subtle">The CFO gives the final approval.</span>}
          </div>
        )}
        {actor.kind === "cfo" && status === "approved" && <div className="mt-4"><Btn onClick={() => { setAsk("reopen"); setNote(""); setErr(null); }}>Unfreeze</Btn></div>}

        {ask && (
          <div className="mt-4 rounded-xl border border-navy/25 bg-navy/[0.04] p-4">
            <p className="text-[13.5px] font-semibold text-ink">
              {ask === "submit" && `Submit ${filled.length} line${filled.length === 1 ? "" : "s"} totalling ${rs(t.total)} to the ${next}? It cannot be edited unless it is returned.${empty ? ` ${empty} line${empty === 1 ? " has" : "s have"} no ${h.next} and will not be carried forward.` : ""}`}
              {ask === "hod_approve" && `Approve ${rs(t.total)} for ${deptLabel(department)}? It will be forwarded to Finance and the CFO for final approval.`}
              {ask === "approve" && `Approve ${rs(t.total)} for ${deptLabel(department)}? ${rs(t.vertical)} will be charged to the selected verticals and ${rs(t.common)} distributed through allocation.`}
              {ask === "return" && "State the changes required."}
              {ask === "reopen" && "Once unfrozen, this cost is excluded from the P&L until it is approved again. State the reason."}
            </p>
            {(ask === "return" || ask === "reopen") && <textarea autoFocus aria-label="Reason" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} rows={2} className={cn(field, "mt-3")} />}
            <div className="mt-3 flex gap-2">
              <Btn main busy={!!busy} onClick={() => (ask === "submit" ? onSubmit() : decide(ask))}>{busy ? "Working…" : { submit: `Submit to ${next}`, hod_approve: "Approve", approve: "Approve and freeze", return: "Return for revision", reopen: "Unfreeze" }[ask]}</Btn>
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
            <Btn onClick={() => add([blank()])}>Add vendor</Btn>
            {enters && <UploadSheet department={department} onRows={fromFile} onError={setErr} />}
            {fillable > 0 && (
              <span className="flex items-center gap-1.5 text-[12.5px] text-ink-muted">
                <Btn onClick={fillRest}>Fill {fillable} empty line{fillable === 1 ? "" : "s"} from {h.total}</Btn>
                plus <input aria-label="Increase in percent" inputMode="numeric" value={uplift} onChange={(e) => setUplift(e.target.value.replace(/[^0-9.]/g, "").slice(0, 5))} className={cn(field, "w-14 text-right font-mono")} />%
              </span>
            )}
            <div className="flex-1" />
            {dirty && <span className="text-[12.5px] text-gold font-semibold">Unsaved changes</span>}
            {revises && <Btn busy={!!busy} onClick={() => { setRows(sheetRows(year.rows, lines).map(toRow)); setDirty(false); setTried(false); setErr(null); setRevising(false); }}>Cancel</Btn>}
            <Btn main={revises} busy={!!busy || !dirty || (revises && !filled.length)} onClick={onSave}>{busy === "save" ? "Saving…" : revises ? "Save changes" : "Save draft"}</Btn>
            {enters && <Btn main busy={!!busy || !filled.length} onClick={() => { setTried(true); setErr(null); const i = rows.findIndex((r) => problemOf(r)); if (i >= 0) setErr(`Line ${i + 1}: ${problemOf(rows[i])!.toLowerCase()}.`); else setAsk("submit"); }}>Submit to {next}</Btn>}
          </div>
        )}
        {rows.length > 12 && (
          <div className="flex items-center gap-3 border-b border-[var(--border)] px-5 py-2.5">
            <input type="search" aria-label="Find a line" placeholder="Find a vendor or expense" value={find} onChange={(e) => setFind(e.target.value)} className={cn(field, "max-w-[280px] py-1.5")} />
            <span className="text-[12px] text-ink-subtle">{q ? `${shown.length} of ${rows.length} lines` : `${rows.length} lines`}{canEdit && empty > 0 ? `, ${empty} without ${h.next}. Leave it blank for a cost that will not continue.` : ""}</span>
          </div>
        )}
        {!rows.length ? (
          <div className="px-6 py-14 text-center">
            <p className="text-[15px] font-semibold text-ink">{hidden ? (status === "submitted" ? `Pending with the ${head}` : `${deptLabel(department)} has not submitted this cost`) : "No vendors added"}</p>
            <p className="mt-1.5 text-[13px] text-ink-subtle">{canEdit ? "Add a vendor, or use Upload Excel. Use Download Excel for the template." : `No cost is recorded for ${current}.`}</p>
          </div>
        ) : (
          <div className="max-h-[72vh] overflow-auto">
            <table className="fm-table fm-sheet" style={{ minWidth: canEdit ? 1270 : 1120 }}>
              <thead><tr>
                {[["Vendor Name"], ["Expenses Head"], ["Charged To"], ["Nature of Expenses"]].map(([x], i) => <th key={x} className={i ? undefined : "pin"} style={{ minWidth: [190, 125, 130, 115][i] }}>{x}</th>)}
                <th className="r aop">{h.aop}<Sub>Full year</Sub></th><th className="r">{h.ytd}<Sub>{h.notes.ytd}</Sub></th><th className="r" style={canEdit && year.last < 12 ? { minWidth: 110 } : undefined}>{h.rest}<Sub>{canEdit && year.last < 12 ? "Your figure, or the estimate" : h.notes.rest}</Sub></th><th className="r full">{h.total}<Sub>{h.notes.total}</Sub></th>
                <th className="r plan" style={{ minWidth: canEdit ? 125 : 105 }}>{h.next}<Sub>{h.notes.next}</Sub></th><th className="r" style={{ minWidth: 105 }}>{h.up}<Sub>{h.notes.up}</Sub></th>{canEdit && <th style={{ width: 28 }} />}
              </tr></thead>
              <tbody>
                {shown.map(({ r, i }) => {
                  const need = tried && canEdit ? problemOf(r) : null, mark = (on: boolean) => (need && on ? "border-edred" : "");
                  const before = vendorBefore(r), b = thisYearOf(r), typing = canEdit && (!r.base || !!before || r.open);
                  return (
                    <tr key={r.id}>
                      <td className="pin">
                        <div className="flex items-start gap-2">
                          <span className="w-5 shrink-0 pt-px text-right text-[11px] text-ink-subtle">{i + 1}</span>
                          <div className="min-w-0 flex-1">
                            {typing
                              ? <input aria-label={`Vendor, line ${i + 1}`} list="dc-vendors" placeholder="Vendor name" maxLength={200} autoFocus={r.open} value={r.vendor_name} onChange={(e) => edit(r.id, { vendor_name: e.target.value })} className={cn(field, "py-1.5", mark(!r.vendor_name.trim()))} />
                              : <div className="text-[13px] font-semibold leading-snug text-ink">{r.vendor_name}</div>}
                            {before && <div className="mt-0.5 text-[11px] leading-snug text-ink-subtle">{current}: {before}</div>}
                            {canEdit && r.base && (typing
                              ? <button type="button" aria-label={`Keep the ${current} vendor, line ${i + 1}`} onClick={() => edit(r.id, { vendor_name: r.base!.vendor_name, open: false })} className="text-[11px] font-semibold text-navy hover:underline">Keep {current} vendor</button>
                              : <button type="button" aria-label={`Change vendor, line ${i + 1}`} onClick={() => setRows((x) => x.map((y) => (y.id === r.id ? { ...y, open: true } : y)))} className="text-[11px] font-semibold text-navy hover:underline">Change vendor</button>)}
                          </div>
                        </div>
                      </td>
                      {canEdit ? (
                        <>
                          <td><input aria-label={`Expenses head, line ${i + 1}`} list="dc-heads" placeholder="Expenses head" maxLength={200} value={r.expense_head} title={r.expense_head} onChange={(e) => edit(r.id, { expense_head: e.target.value })} className={cn(field, "px-2 py-1.5 text-[12.5px]", mark(!r.expense_head.trim()))} /></td>
                          <td><ChargeTo compact label={`Charged to, line ${i + 1}`} row={r} verticals={verticals} onChange={(p) => edit(r.id, p)} /></td>
                          <td><input aria-label={`Nature of expenses, line ${i + 1}`} value={r.remarks ?? ""} maxLength={500} title={r.remarks ?? undefined} onChange={(e) => edit(r.id, { remarks: e.target.value || null })} className={cn(field, "px-2 py-1.5 text-[12.5px]")} /></td>
                        </>
                      ) : (
                        <><td className="text-[13px] text-ink-muted">{r.expense_head}</td><td className="text-[13px] text-ink-muted">{r.allocation === "vertical" ? vName(r.business_unit_id) : ALLOCATED_LABEL[r.allocation]}</td><td className="text-[12.5px] text-ink-muted">{r.remarks}</td></>
                      )}
                      <td className="r aop text-ink">{b?.aop != null ? n0(b.aop) : "—"}</td><td className="r text-ink-muted">{b ? n0(b.ytd) : "—"}</td><td className="r text-ink-subtle">{!b ? "—" : canEdit && year.last < 12
                        ? <input aria-label={`${h.rest}, line ${i + 1}`} inputMode="decimal" placeholder={n0(b.auto)} title={r.rest ? `Estimate: ${n0(b.auto)}. Clear to use it.` : "Estimate. Enter your own figure to replace it."} value={r.rest === "" || r.rest.endsWith(".") ? r.rest : grouped(r.rest)} onChange={(e) => { const v = typed(e.target.value); if (v !== null) edit(r.id, { rest: v }); }} className={cn(field, "px-2 py-1.5 text-right font-mono")} />
                        : <>{r.rest ? <span className="text-ink">{n0(b.rest)}</span> : n0(b.rest)}{r.rest && <Sub>Entered</Sub>}</>}</td><td className="r full font-semibold text-ink">{b ? n0(b.total) : "—"}</td>
                      <td className="r plan">{canEdit
                        ? <input aria-label={`${h.next}, line ${i + 1}`} inputMode="decimal" placeholder="0" value={r.amount_inr === "" || r.amount_inr.endsWith(".") ? r.amount_inr : grouped(r.amount_inr)} onChange={(e) => { const v = typed(e.target.value); if (v !== null) edit(r.id, { amount_inr: v }); }} className={cn(field, "px-2 py-1.5 text-right font-mono", mark(isBlank(r)))} />
                        : <b className="text-navy">{isBlank(r) ? "—" : n0(Number(r.amount_inr))}</b>}</td>
                      <td className="r">{isBlank(r) ? <span className="text-ink-subtle">—</span> : <Increase now={Number(r.amount_inr) || 0} was={b?.total ?? 0} fresh={!r.base} />}</td>
                      {canEdit && <td>{!r.first && <button aria-label={`Remove line ${i + 1}`} title="Remove" onClick={() => { setRows((x) => x.filter((y) => y.id !== r.id)); setDirty(true); setDone(null); }} className="px-2 py-1 text-[15px] text-ink-subtle hover:text-edred">×</button>}</td>}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot><tr>
                <td className="pin text-[13px] text-navy">Total{q ? ", all lines" : ""}</td><td /><td /><td />
                <td className="r aop text-navy">{n0(was.aop)}</td><td className="r">{n0(was.ytd)}</td><td className="r">{n0(was.rest)}</td><td className="r full text-navy">{n0(was.total)}</td>
                <td className="r plan text-navy">{filled.length ? n0(t.total) : "—"}</td><td className="r">{filled.length ? <Increase now={t.total} was={was.total} /> : "—"}</td>{canEdit && <td />}
              </tr></tfoot>
            </table>
            {canEdit && <><datalist id="dc-vendors">{[...new Set(year.rows.map((l) => l.vendor_name))].map((v) => <option key={v} value={v} />)}</datalist><datalist id="dc-heads">{[...new Set([...year.rows.map((l) => l.expense_head), ...EXPENSE_HEADS])].map((v) => <option key={v} value={v} />)}</datalist></>}
          </div>
        )}
      </CardBody></Card>
    </div>
  );
}

const n0 = (v: number) => Math.round(v).toLocaleString("en-IN");
const Sub = ({ children }: { children: React.ReactNode }) => <span className="block text-[10.5px] font-medium text-ink-subtle">{children}</span>;
/** "+8.0%" */
export const pct = (now: number, was: number) => { const p = ((now - was) / was) * 100; return `${p < 0 ? "−" : "+"}${Math.abs(p).toFixed(1)}%`; };
/** The change on the year before, as an amount and a percentage. More cost is red, less is green. */
export function Increase({ now, was, fresh, show = n0 }: { now: number; was: number; /** Not on this year's sheet at all. */ fresh?: boolean; show?: (v: number) => string }) {
  const d = now - was;
  return <span className={Math.round(d) > 0 ? "text-edred" : Math.round(d) < 0 ? "text-edgreen" : "text-ink-subtle"}>{Math.round(d) === 0 ? "0" : `${d > 0 ? "+" : "−"}${show(Math.abs(d))}`}<span className="block text-[11px]">{was > 0 ? pct(now, was) : fresh ? "New" : ""}</span></span>;
}

/** Keeps digits and one decimal point; null when the number is too long. */
export function typed(raw: string): string | null {
  const v = raw.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1");
  return v.length <= 15 ? v : null;
}
type Charge = Pick<Line, "allocation" | "business_unit_id">;
export function ChargeTo({ compact, label, row, verticals, onChange }: { compact?: boolean; label: string; row: Charge; verticals: Vertical[]; onChange: (p: Charge) => void }) {
  return (
    <select aria-label={label} value={row.allocation === "vertical" ? row.business_unit_id ?? "" : row.allocation} onChange={(e) => onChange(e.target.value in ALLOCATED_LABEL ? { allocation: e.target.value as Allocation, business_unit_id: null } : { allocation: "vertical", business_unit_id: e.target.value })} className={cn(field, compact && "px-1.5 py-1.5 text-[12.5px]")}>
      <optgroup label="Allocated"><option value="common">{ALLOCATED_LABEL.common}</option><option value="mid">{ALLOCATED_LABEL.mid}</option></optgroup>
      <optgroup label="Direct to one vertical">{verticals.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</optgroup>
    </select>
  );
}
/** "1250000.5" → "12,50,000.5" while typing. */
export function grouped(v: string) {
  const [a, b] = v.split(".");
  return (a ? Number(a).toLocaleString("en-IN") : "0") + (b === undefined ? "" : `.${b}`);
}
export function Stat({ label, value, note, strong }: { label: string; value: string; note?: string; strong?: boolean }) {
  return <div><div className="text-[12px] font-semibold text-ink-subtle">{label}</div><div className={cn("mt-1 font-mono tabular font-bold", strong ? "text-[20px] text-navy" : "text-[16px] text-ink")}>{value}</div>{note && <div className="text-[12px] text-ink-subtle">{note}</div>}</div>;
}
export function Btn({ main, busy, onClick, children }: { main?: boolean; busy?: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" disabled={busy} onClick={onClick} className={cn("px-3.5 py-2 rounded-lg text-[12.5px] font-semibold transition disabled:opacity-50", main ? "bg-navy text-white hover:brightness-110" : "border border-[var(--border)] bg-card text-ink-muted hover:text-navy hover:border-navy")}>{children}</button>;
}
