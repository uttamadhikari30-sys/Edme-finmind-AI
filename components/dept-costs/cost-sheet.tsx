"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { ALLOCATED_LABEL, canEnter, canRevise, deptLabel, EXPENSE_HEADS, headOf, isHidden, lineKey, lineProblem, totals, type Actor, type DeptId, type Line, type Sheet, type StoredLine, type Vertical, type Allocation } from "@/lib/dept-costs/model";
import { Notice, statusOf, when } from "@/components/dept-costs/dept-costs-client";

type Row = Omit<Line, "amount_inr"> & { amount_inr: string; id: number };
let seq = 0;
const toRow = (l: Line): Row => ({ vendor_name: l.vendor_name, expense_head: l.expense_head, amount_inr: String(l.amount_inr), allocation: l.allocation, business_unit_id: l.business_unit_id, remarks: l.remarks, id: ++seq });
const blank = (): Row => ({ vendor_name: "", expense_head: "", amount_inr: "", allocation: "common", business_unit_id: null, remarks: null, id: ++seq });
export const rs = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;
export const field = "w-full rounded-md border border-[var(--border)] bg-card px-2.5 py-2 text-[13px] text-ink focus:border-navy outline-none";

/** One department's costs for one year: entry, its head's approval and the CFO's. */
export default function CostSheet({ actor, department, fy, sheet, lines, previous, previousLabel, verticals, onDirty, due }: {
  actor: Actor; department: DeptId; fy: string; sheet?: Sheet; lines: StoredLine[]; previous: StoredLine[];
  previousLabel?: string; verticals: Vertical[]; onDirty: (d: boolean) => void; due?: React.ReactNode;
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
  const [rows, setRows] = useState<Row[]>(() => lines.map(toRow));
  const [dirty, setDirtyState] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [ask, setAsk] = useState<"return" | "reopen" | "hod_approve" | "approve" | "submit" | null>(null);
  const [note, setNote] = useState("");

  const setDirty = (d: boolean) => { setDirtyState(d); onDirty(d); };
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const prevByKey = useMemo(() => {
    const m = new Map<string, number>();
    for (const l of previous) m.set(lineKey(l), (m.get(lineKey(l)) ?? 0) + l.amount_inr);
    return m;
  }, [previous]);
  const used = useMemo(() => new Set(rows.map(lineKey)), [rows]);
  const missing = previous.filter((l) => !used.has(lineKey(l)));
  const t = totals(rows.map((r) => ({ ...r, amount_inr: Number(r.amount_inr) || 0 })));
  const prevTotal = totals(previous).total;
  const change = prevTotal > 0 ? ((t.total - prevTotal) / prevTotal) * 100 : null;
  const vName = (id: string | null) => verticals.find((v) => v.id === id)?.name ?? "—";

  const edit = (id: number, patch: Partial<Row>) => { setRows((r) => r.map((x) => (x.id === id ? { ...x, ...patch } : x))); setDirty(true); setDone(null); };
  const add = (r: Row[]) => { setRows((x) => [...x, ...r]); setDirty(true); setDone(null); };

  async function call(body: object): Promise<{ version: number } | null> {
    try {
      const r = await fetch("/api/dept-costs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ department, fy, ...body }) });
      const j = await r.json().catch(() => ({}));
      // An expired session answers with the sign-in page, which also looks "ok".
      if (r.ok && j.ok) return j;
      setErr(j.error || (r.redirected ? "You have been signed out. Sign in again in another tab, then come back and save." : "This did not go through. Try again."));
    } catch { setErr("This did not go through. Check your connection and try again."); }
    return null;
  }

  async function save(): Promise<number | null> {
    setTried(true); setErr(null);
    const bad = rows.findIndex((r) => lineProblem(r));
    if (bad >= 0) { setErr(`Line ${bad + 1}: ${lineProblem(rows[bad])!.toLowerCase()}.`); return null; }
    const res = await call({ action: "save", version, lines: rows.map(({ id: _id, ...r }) => ({ ...r, amount_inr: Number(r.amount_inr), business_unit_id: r.allocation === "vertical" ? r.business_unit_id : null })) });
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
    if ((action === "return" || action === "reopen") && !note.trim()) return setErr(action === "return" ? "Say what needs to change." : "Say why this is being unfrozen.");
    setBusy(action); setErr(null);
    if (await call({ action, version, note: note.trim() || undefined })) setAsk(null);
    router.refresh();
    setBusy(null);
  }

  const st = statusOf(status, department);
  return (
    <div className="space-y-4">
      <Card><CardBody className="py-4">
        <div className="flex items-start gap-x-8 gap-y-4 flex-wrap">
          <div className="min-w-[180px]">
            <h3 className="font-serif text-[18px] font-bold text-navy">{deptLabel(department)} · {fy} AOP</h3>
            {<span className={cn("pill mt-1.5 inline-block", st.pill)}>{rows.length || sheet ? st.label : "Not started"}</span>}
            {due}
          </div>
          {!hidden && <>
          <Stat label="Total cost" value={rs(t.total)} strong />
          {previousLabel && <Stat label={previousLabel} value={prevTotal > 0 ? rs(prevTotal) : "No costs yet"} note={change === null ? undefined : `${change >= 0 ? "+" : "−"}${Math.abs(change).toFixed(1)}% this time`} />}
          <Stat label="Common cost" value={rs(t.common)} />
          <Stat label="Specific verticals" value={rs(t.vertical)} />
          </>}
        </div>
        {status === "submitted" && <p className="mt-3 text-[13px] text-ink-muted">Submitted by {sheet!.submitted_by_name}, {when(sheet!.submitted_at)}. {actor.kind === "hod" ? "Approving sends it to Finance and the CFO." : `It is locked while the ${head} reviews it, then it goes to Finance and the CFO.`}</p>}
        {status === "hod_approved" && <p className="mt-3 text-[13px] text-ink-muted">{sheet!.loaded ? "Loaded from Excel" : "Submitted"} by {sheet!.submitted_by_name}, {when(sheet!.submitted_at)}. {sheet!.hod_at && `Approved by the ${head}, ${sheet!.hod_by_name}, ${when(sheet!.hod_at)}. `}{actor.kind === "cfo" ? "You can edit it, send it back, or approve it. Approving adds it to the P&L and freezes it." : actor.kind === "finance" ? "You can edit it or send it back." : "It is locked while Finance and the CFO review it."}</p>}
        {status === "approved" && <p className="mt-3 text-[13px] text-ink-muted">{sheet!.hod_at && `Approved by the ${head}, ${sheet!.hod_by_name}, ${when(sheet!.hod_at)}. `}Final approval by {sheet!.reviewed_by_name}, {when(sheet!.reviewed_at)}. Vertical costs are in that vertical&apos;s P&amp;L, and common cost is shared through the Allocation Rules.</p>}
        {!hidden && sheet?.edited_at && <p className="mt-2 text-[13px] text-ink"><b>Changed during review</b> by {sheet.edited_by_name}, {when(sheet.edited_at)}.{sheet.submitted_inr != null && ` Before that it was ${rs(Number(sheet.submitted_inr))}.`}</p>}
        {status === "returned" && <div className="mt-3 rounded-lg border border-edred/30 bg-edred/[0.06] px-4 py-2.5 text-[13px] text-ink"><b>{sheet!.reviewed_by_name} sent this back:</b> {sheet!.note}</div>}

        {returns && !revising && (
          <div className="mt-4 flex gap-2 flex-wrap">
            {decides && <Btn main onClick={() => { setAsk(actor.kind === "hod" ? "hod_approve" : "approve"); setErr(null); }}>{actor.kind === "hod" ? "Approve" : "Approve and freeze"}</Btn>}
            <Btn onClick={() => { setAsk("return"); setNote(""); setErr(null); }}>Send back</Btn>
            {revises && <Btn onClick={() => { setRevising(true); setAsk(null); setErr(null); setDone(null); }}>Edit costs</Btn>}
            {actor.kind === "finance" && <span className="self-center text-[12.5px] text-ink-subtle">The CFO gives the final approval.</span>}
          </div>
        )}
        {actor.kind === "cfo" && status === "approved" && <div className="mt-4"><Btn onClick={() => { setAsk("reopen"); setNote(""); setErr(null); }}>Unfreeze</Btn></div>}

        {ask && (
          <div className="mt-4 rounded-xl border border-navy/25 bg-navy/[0.04] p-4">
            <p className="text-[13.5px] font-semibold text-ink">
              {ask === "submit" && `Submit ${rows.length} line${rows.length === 1 ? "" : "s"} totalling ${rs(t.total)} to the ${next}? You cannot edit it unless it is sent back.`}
              {ask === "hod_approve" && `Approve ${rs(t.total)} for ${deptLabel(department)}? It goes to Finance and the CFO for final approval.`}
              {ask === "approve" && `Approve ${rs(t.total)} for ${deptLabel(department)}? ${rs(t.vertical)} goes to the chosen verticals and ${rs(t.common)} to allocation.`}
              {ask === "return" && "What needs to change?"}
              {ask === "reopen" && "Unfreezing takes this cost out of the P&L until it is approved again. Why is it being unfrozen?"}
            </p>
            {(ask === "return" || ask === "reopen") && <textarea autoFocus aria-label="Reason" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} rows={2} className={cn(field, "mt-3")} />}
            <div className="mt-3 flex gap-2">
              <Btn main busy={!!busy} onClick={() => (ask === "submit" ? onSubmit() : decide(ask))}>{busy ? "Working…" : { submit: `Submit to ${next}`, hod_approve: "Approve", approve: "Approve and freeze", return: "Send back", reopen: "Unfreeze" }[ask]}</Btn>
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
            <Btn onClick={() => add([blank()])}>+ Add vendor</Btn>
            {missing.length > 0 && <Btn onClick={() => add(missing.map(toRow))}>Copy {missing.length} vendor{missing.length === 1 ? "" : "s"} from {previousLabel}</Btn>}
            <div className="flex-1" />
            {dirty && <span className="text-[12.5px] text-gold font-semibold">Not saved</span>}
            {revises && <Btn busy={!!busy} onClick={() => { setRows(lines.map(toRow)); setDirty(false); setTried(false); setErr(null); setRevising(false); }}>Cancel</Btn>}
            <Btn main={revises} busy={!!busy || !dirty || (revises && !rows.length)} onClick={onSave}>{busy === "save" ? "Saving…" : revises ? "Save changes" : "Save draft"}</Btn>
            {enters && <Btn main busy={!!busy || !rows.length} onClick={() => { setTried(true); setErr(null); const i = rows.findIndex((r) => lineProblem(r)); if (i >= 0) setErr(`Line ${i + 1}: ${lineProblem(rows[i])!.toLowerCase()}.`); else setAsk("submit"); }}>Submit to {next}</Btn>}
          </div>
        )}
        {!rows.length ? (
          <div className="px-6 py-14 text-center">
            <p className="text-[15px] font-semibold text-ink">{hidden ? (status === "submitted" ? `Waiting for the ${head}` : `${deptLabel(department)} is still preparing this`) : revises ? "Keep at least one line" : "No vendors added yet"}</p>
            <p className="mt-1.5 text-[13px] text-ink-subtle">{hidden ? `You will see the detail here once the ${head ?? "department"} ${head ? "approves" : "submits"} it.` : revises ? "Add a vendor, or cancel and send the cost back to the department." : canEdit ? (missing.length ? `Copy the vendors from ${previousLabel}, or add a new vendor.` : "Add a vendor to begin.") : "This department has not entered any cost."}</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="fm-table" style={{ minWidth: canEdit ? 1080 : 820 }}>
              <thead><tr>
                <th style={{ width: 40 }}>#</th><th style={{ width: "21%" }}>Vendor</th><th style={{ width: "18%" }}>Expense head</th>{previousLabel && <th className="r">{previousLabel} (₹)</th>}
                <th className="r" style={{ width: 150 }}>Cost (₹)</th><th style={{ width: "19%" }}>Charge to</th><th>Remarks</th>{canEdit && <th style={{ width: 40 }} />}
              </tr></thead>
              <tbody>
                {rows.map((r, i) => {
                  const was = prevByKey.get(lineKey(r));
                  const need = tried && canEdit ? lineProblem(r) : null;
                  const mark = (on: boolean) => (need && on ? "border-edred" : "");
                  return (
                    <tr key={r.id}>
                      <td className="text-ink-subtle">{i + 1}</td>
                      {canEdit ? (
                        <>
                          <td><input aria-label={`Vendor, line ${i + 1}`} list="dc-vendors" placeholder="Vendor name" maxLength={200} value={r.vendor_name} onChange={(e) => edit(r.id, { vendor_name: e.target.value })} className={cn(field, mark(!r.vendor_name.trim()))} /></td>
                          <td><input aria-label={`Expense head, line ${i + 1}`} list="dc-heads" placeholder="Expense head" maxLength={200} value={r.expense_head} onChange={(e) => edit(r.id, { expense_head: e.target.value })} className={cn(field, mark(!r.expense_head.trim()))} /></td>
                          {previousLabel && <td className="r text-ink-subtle">{was === undefined ? (r.vendor_name.trim() && previous.length ? "New" : "—") : Math.round(was).toLocaleString("en-IN")}</td>}
                          <td><input aria-label={`Cost, line ${i + 1}`} inputMode="decimal" placeholder="0" value={r.amount_inr === "" || r.amount_inr.endsWith(".") ? r.amount_inr : grouped(r.amount_inr)} onChange={(e) => { const v = typed(e.target.value); if (v !== null) edit(r.id, { amount_inr: v }); }} className={cn(field, "text-right font-mono", mark(r.amount_inr.trim() === ""))} /></td>
                          <td>
                            <ChargeTo label={`Charge to, line ${i + 1}`} row={r} verticals={verticals} onChange={(p) => edit(r.id, p)} />
                          </td>
                          <td><input aria-label={`Remarks, line ${i + 1}`} value={r.remarks ?? ""} maxLength={500} onChange={(e) => edit(r.id, { remarks: e.target.value || null })} className={field} /></td>
                          <td><button aria-label={`Remove line ${i + 1}`} title="Remove" onClick={() => { setRows((x) => x.filter((y) => y.id !== r.id)); setDirty(true); setDone(null); }} className="px-2 py-1 text-[15px] text-ink-subtle hover:text-edred">×</button></td>
                        </>
                      ) : (
                        <>
                          <td className="text-[13px] font-semibold text-ink">{r.vendor_name}</td><td className="text-[13px] text-ink-muted">{r.expense_head}</td>
                          {previousLabel && <td className="r text-ink-subtle">{was === undefined ? (previous.length ? "New" : "—") : Math.round(was).toLocaleString("en-IN")}</td>}
                          <td className="r font-bold text-navy">{Math.round(Number(r.amount_inr)).toLocaleString("en-IN")}</td>
                          <td className="text-[13px] text-ink-muted">{r.allocation === "vertical" ? vName(r.business_unit_id) : ALLOCATED_LABEL[r.allocation]}</td><td className="text-[12.5px] text-ink-subtle">{r.remarks}</td>
                        </>
                      )}
                    </tr>
                  );
                })}
                <tr className="font-bold"><td /><td colSpan={2} className="text-[13px] text-navy">Total</td>{previousLabel && <td className="r text-ink-subtle">{Math.round(prevTotal).toLocaleString("en-IN")}</td>}<td className="r text-navy">{Math.round(t.total).toLocaleString("en-IN")}</td><td colSpan={canEdit ? 3 : 2} /></tr>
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
