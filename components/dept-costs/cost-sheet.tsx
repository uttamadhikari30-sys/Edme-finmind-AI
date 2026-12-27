"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ALLOCATED_LABEL, canEnter, canRevise, carryForward, deptLabel, EXPENSE_HEADS, headOf, isHidden, keyed, lineProblem, totals, type Actor, type DeptId, type Line, type Sheet, type StoredLine, type Vertical, type Allocation } from "@/lib/dept-costs/model";
import { Notice, statusOf, when } from "@/components/dept-costs/dept-costs-client";
import { useUnsaved } from "@/lib/ui/unsaved";
import UploadSheet from "@/components/dept-costs/upload-sheet";
import type { FileRow } from "@/lib/dept-costs/read-sheet";

/** `carried` = a line of this year nobody has filled in for next year yet. */
type Row = Omit<Line, "amount_inr"> & { amount_inr: string; was: number | null; carried: boolean; id: number };
let seq = 0;
const toRow = ({ amount_inr, ...l }: ReturnType<typeof carryForward>[number]): Row => ({ ...l, amount_inr: amount_inr === null ? "" : String(amount_inr), id: ++seq });
const blank = (): Row => ({ vendor_name: "", expense_head: "", amount_inr: "", allocation: "common", business_unit_id: null, remarks: null, was: null, carried: false, id: ++seq });
/** A carried line with no cost is left out; every other line has to be complete. */
const problemOf = (r: Row) => (r.carried && r.amount_inr.trim() === "" ? null : lineProblem(r));
export const rs = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
export const field = "w-full rounded-md border border-[var(--border)] bg-card px-2.5 py-2 text-[13px] text-ink focus:border-navy outline-none";

/** One department's costs for one year: entry, its head's approval and the CFO's. */
export default function CostSheet({ actor, department, fy, sheet, lines, previous, previousLabel, spent, verticals, onDirty, due }: {
  actor: Actor; department: DeptId; fy: string; sheet?: Sheet; lines: StoredLine[]; previous: StoredLine[];
  previousLabel?: string; spent?: { label: string; lines: StoredLine[] }; verticals: Vertical[]; onDirty: (d: boolean) => void; due?: React.ReactNode;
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
  const [rows, setRows] = useState<Row[]>(() => carryForward(previous, lines, enters).map(toRow));
  const [dirty, setDirtyState] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [ask, setAsk] = useState<"return" | "reopen" | "hod_approve" | "approve" | "submit" | null>(null);
  const [note, setNote] = useState("");

  const setDirty = (d: boolean) => { setDirtyState(d); onDirty(d); };
  useUnsaved(dirty);

  // What was spent so far on each of this year's lines, beside its AOP.
  const spentByKey = useMemo(() => {
    const months = new Map<string, StoredLine[]>(), by = new Map<string, number>();
    for (const l of spent?.lines ?? []) months.set(l.fiscal_year, [...(months.get(l.fiscal_year) ?? []), l]);
    for (const ls of months.values()) for (const l of keyed(ls)) by.set(l.key, (by.get(l.key) ?? 0) + l.amount_inr);
    return by;
  }, [spent]);
  const showSpent = spentByKey.size > 0;
  const filled = rows.filter((r) => !(r.carried && r.amount_inr.trim() === "")), empty = rows.length - filled.length;
  const t = totals(filled.map((r) => ({ ...r, amount_inr: Number(r.amount_inr) || 0 })));
  const [uplift, setUplift] = useState("0");
  const prevTotal = totals(previous).total;
  const change = prevTotal > 0 ? ((t.total - prevTotal) / prevTotal) * 100 : null;
  const vName = (id: string | null) => verticals.find((v) => v.id === id)?.name ?? "—";

  const edit = (id: number, patch: Partial<Row>) => { setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x))); setDirty(true); setDone(null); };
  const add = (r: Row[]) => { setRows((x) => [...x, ...r]); setDirty(true); setDone(null); };
  const text = (r: Row, patch: Partial<Row>) => edit(r.id, { ...patch, carried: false });
  function fillRest() {
    const by = 1 + (Number(uplift) || 0) / 100;
    setRows((x) => x.map((r) => (r.carried && r.amount_inr.trim() === "" && r.was !== null ? { ...r, amount_inr: String(Math.round(r.was * by)) } : r)));
    setDirty(true); setDone(null);
  }
  function fromFile(list: FileRow[], note: string) {
    // Lines that came from this year keep their comparison, whatever they are called now.
    const read = carryForward(previous, list.map(({ amounts, ...l }) => ({ ...l, amount_inr: amounts[0] ?? NaN })), enters);
    setRows(read.map((l) => { const unset = l.amount_inr === null || Number.isNaN(l.amount_inr); return { ...toRow({ ...l, amount_inr: unset ? null : l.amount_inr }), carried: l.carried || (unset && !!l.source_key) }; }));
    setDirty(true); setDone(note); setTried(false); setErr(null);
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
    if (bad >= 0) { setErr(`Line ${bad + 1}: ${problemOf(rows[bad])!.toLowerCase()}.`); return null; }
    const res = await call({ action: "save", version, lines: filled.map(({ id: _id, was: _w, carried: _c, ...r }) => ({ ...r, amount_inr: Number(r.amount_inr), business_unit_id: r.allocation === "vertical" ? r.business_unit_id : null })) });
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
          <Stat label="Total cost" value={rs(t.total)} strong />
          {previousLabel && <Stat label={previousLabel} value={prevTotal > 0 ? rs(prevTotal) : "No costs recorded"} note={change === null || change <= -100 ? undefined : `${change >= 0 ? "+" : "−"}${Math.abs(change).toFixed(1)}% change`} />}
          <Stat label="Common cost" value={rs(t.common)} />
          <Stat label="Direct to verticals" value={rs(t.vertical)} note={previousLabel && t.vertical > 0 ? "Shown in each vertical's AOP once saved" : undefined} />
          </>}
        </div>
        {status === "submitted" && <p className="mt-3 text-[13px] text-ink-muted">Submitted by {sheet!.submitted_by_name}, {when(sheet!.submitted_at)}. {actor.kind === "hod" ? "On approval it is forwarded to Finance and the CFO." : `It is locked during review by the ${head}, after which it is forwarded to Finance and the CFO.`}</p>}
        {status === "hod_approved" && <p className="mt-3 text-[13px] text-ink-muted">Submitted by {sheet!.submitted_by_name}, {when(sheet!.submitted_at)}. {sheet!.hod_at && `Approved by the ${head}, ${sheet!.hod_by_name}, ${when(sheet!.hod_at)}. `}{actor.kind === "cfo" ? "You may edit it, return it or approve it. On approval it is included in the P&L and frozen." : actor.kind === "finance" ? "You may edit it or return it for revision." : "It is locked while Finance and the CFO review it."}</p>}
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
              {ask === "submit" && `Submit ${filled.length} line${filled.length === 1 ? "" : "s"} totalling ${rs(t.total)} to the ${next}? It cannot be edited unless it is returned.${empty ? ` ${empty} line${empty === 1 ? " has" : "s have"} no cost and will be excluded.` : ""}`}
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
        {done && !dirty && <div className="mt-3"><Notice ok>{done}</Notice></div>}
      </CardBody></Card>

      <Card><CardBody className="p-0">
        {canEdit && (
          <div className="flex items-center gap-2 flex-wrap px-5 py-3.5 border-b border-[var(--border)]">
            <Btn onClick={() => add([blank()])}>Add vendor</Btn>
            {enters && <UploadSheet department={department} sheet={previousLabel ? "next" : "aop"} fy={fy} onRows={fromFile} onError={setErr} />}
            {enters && empty > 0 && (
              <span className="flex items-center gap-1.5 text-[12.5px] text-ink-muted">
                <Btn onClick={fillRest}>Fill {empty} empty line{empty === 1 ? "" : "s"} from {previousLabel}</Btn>
                plus <input aria-label="Increase in percent" inputMode="numeric" value={uplift} onChange={(e) => setUplift(e.target.value.replace(/[^0-9.]/g, "").slice(0, 5))} className={cn(field, "w-14 text-right font-mono")} />%
              </span>
            )}
            <div className="flex-1" />
            {dirty && <span className="text-[12.5px] text-gold font-semibold">Unsaved changes</span>}
            {revises && <Btn busy={!!busy} onClick={() => { setRows(carryForward(previous, lines, false).map(toRow)); setDirty(false); setTried(false); setErr(null); setRevising(false); }}>Cancel</Btn>}
            <Btn main={revises} busy={!!busy || !dirty || (revises && !filled.length)} onClick={onSave}>{busy === "save" ? "Saving…" : revises ? "Save changes" : "Save draft"}</Btn>
            {enters && <Btn main busy={!!busy || !filled.length} onClick={() => { setTried(true); setErr(null); const i = rows.findIndex((r) => problemOf(r)); if (i >= 0) setErr(`Line ${i + 1}: ${problemOf(rows[i])!.toLowerCase()}.`); else setAsk("submit"); }}>Submit to {next}</Btn>}
          </div>
        )}
        {!rows.length ? (
          <div className="px-6 py-14 text-center">
            <p className="text-[15px] font-semibold text-ink">{hidden ? (status === "submitted" ? `Pending with the ${head}` : `${deptLabel(department)} has not submitted this cost`) : revises ? "At least one line is required" : "No vendors added"}</p>
            <p className="mt-1.5 text-[13px] text-ink-subtle">{hidden ? `Details are displayed once the ${head ?? "department"} ${head ? "approves" : "submits"} it.` : revises ? "Add a vendor, or cancel and return the cost to the department." : canEdit ? "Add a vendor, or use Upload Excel. Use Download Excel for the template." : "This department has not entered any cost."}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="fm-table" style={{ minWidth: (canEdit ? 1080 : 820) + (showSpent ? 110 : 0) }}>
              <thead><tr>
                <th style={{ width: 40 }}>#</th><th style={{ width: "21%" }}>Vendor</th><th style={{ width: "18%" }}>Expense head</th>{previousLabel && <th className="r">{previousLabel} (₹)</th>}{showSpent && <th className="r">{spent!.label} (₹)</th>}
                <th className="r" style={{ width: 150 }}>Cost (₹)</th><th style={{ width: "19%" }}>Charge to</th><th>Nature of expenses</th>{canEdit && <th style={{ width: 40 }} />}
              </tr></thead>
              <tbody>
                {rows.map((r, i) => {
                  const need = tried && canEdit ? problemOf(r) : null;
                  const before = previousLabel && (
                    <>
                      <td className="r text-ink-subtle">{r.was !== null ? Math.round(r.was).toLocaleString("en-IN") : r.source_key ? "Split" : r.vendor_name.trim() && previous.length ? "New" : "—"}</td>
                      {showSpent && <td className="r text-ink-subtle">{r.was !== null && r.source_key && spentByKey.has(r.source_key) ? Math.round(spentByKey.get(r.source_key)!).toLocaleString("en-IN") : "—"}</td>}
                    </>
                  );
                  const mark = (on: boolean) => (need && on ? "border-edred" : "");
                  return (
                    <tr key={r.id}>
                      <td className="text-ink-subtle">{i + 1}</td>
                      {canEdit ? (
                        <>
                          <td><input aria-label={`Vendor, line ${i + 1}`} list="dc-vendors" placeholder="Vendor name" maxLength={200} value={r.vendor_name} onChange={(e) => text(r, { vendor_name: e.target.value })} className={cn(field, mark(!r.vendor_name.trim()))} /></td>
                          <td><input aria-label={`Expense head, line ${i + 1}`} list="dc-heads" placeholder="Expense head" maxLength={200} value={r.expense_head} onChange={(e) => text(r, { expense_head: e.target.value })} className={cn(field, mark(!r.expense_head.trim()))} /></td>
                          {before}
                          <td><input aria-label={`Cost, line ${i + 1}`} inputMode="decimal" placeholder="0" value={r.amount_inr === "" || r.amount_inr.endsWith(".") ? r.amount_inr : grouped(r.amount_inr)} onChange={(e) => { const v = typed(e.target.value); if (v !== null) edit(r.id, { amount_inr: v }); }} className={cn(field, "text-right font-mono", mark(r.amount_inr.trim() === ""))} /></td>
                          <td>
                            <ChargeTo label={`Charge to, line ${i + 1}`} row={r} verticals={verticals} onChange={(p) => edit(r.id, p)} />
                          </td>
                          <td><input aria-label={`Nature of expenses, line ${i + 1}`} value={r.remarks ?? ""} maxLength={500} onChange={(e) => text(r, { remarks: e.target.value || null })} className={field} /></td>
                          <td><button aria-label={`Remove line ${i + 1}`} title="Remove" onClick={() => { setRows((x) => x.filter((y) => y.id !== r.id)); setDirty(true); setDone(null); }} className="px-2 py-1 text-[15px] text-ink-subtle hover:text-edred">×</button></td>
                        </>
                      ) : (
                        <>
                          <td className="text-[13px] font-semibold text-ink">{r.vendor_name}</td><td className="text-[13px] text-ink-muted">{r.expense_head}</td>
                          {before}
                          <td className="r font-bold text-navy">{Math.round(Number(r.amount_inr)).toLocaleString("en-IN")}</td>
                          <td className="text-[13px] text-ink-muted">{r.allocation === "vertical" ? vName(r.business_unit_id) : ALLOCATED_LABEL[r.allocation]}</td><td className="text-[12.5px] text-ink-subtle">{r.remarks}</td>
                        </>
                      )}
                    </tr>
                  );
                })}
                <tr className="font-bold"><td /><td colSpan={2} className="text-[13px] text-navy">Total</td>{previousLabel && <td className="r text-ink-subtle">{Math.round(prevTotal).toLocaleString("en-IN")}</td>}{showSpent && <td className="r text-ink-subtle">{Math.round([...spentByKey.values()].reduce((a, b) => a + b, 0)).toLocaleString("en-IN")}</td>}<td className="r text-navy">{Math.round(t.total).toLocaleString("en-IN")}</td><td colSpan={canEdit ? 3 : 2} /></tr>
              </tbody>
            </table>
            {canEdit && <><datalist id="dc-vendors">{[...new Set(previous.map((l) => l.vendor_name))].map((v) => <option key={v} value={v} />)}</datalist><datalist id="dc-heads">{[...new Set([...previous.map((l) => l.expense_head), ...EXPENSE_HEADS])].map((v) => <option key={v} value={v} />)}</datalist></>}
          </div>
        )}
      </CardBody></Card>
    </div>
  );
}

/** Keeps digits and one decimal point; null when the number is too long. */
export function typed(raw: string): string | null {
  const v = raw.replace(/[^0-9.]/g, "").replace(/(\..*)\./g, "$1");
  return v.length <= 15 ? v : null;
}
type Charge = Pick<Line, "allocation" | "business_unit_id">;
export function ChargeTo({ label, row, verticals, onChange }: { label: string; row: Charge; verticals: Vertical[]; onChange: (p: Charge) => void }) {
  return (
    <select aria-label={label} value={row.allocation === "vertical" ? row.business_unit_id ?? "" : row.allocation} onChange={(e) => onChange(e.target.value in ALLOCATED_LABEL ? { allocation: e.target.value as Allocation, business_unit_id: null } : { allocation: "vertical", business_unit_id: e.target.value })} className={field}>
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
