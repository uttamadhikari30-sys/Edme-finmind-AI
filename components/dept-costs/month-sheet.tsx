"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody } from "@/components/ui/card";
import { formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import { cn } from "@/lib/utils";
import { ALLOCATED_LABEL, deptLabel, EXPENSE_HEADS, monthLabel, monthName, monthsLabel, sheetKey, type Actor, type DeptId, type Vertical } from "@/lib/dept-costs/model";
import type { YearRow } from "@/lib/dept-costs/one-sheet";
import { amountOf, changedCells, newExpenses, newProblem, STATE_LABEL, sumOf, type MonthState, type NewExpense, type Typed } from "@/lib/dept-costs/month-edit";
import type { Freeze } from "@/lib/dept-costs/server";
import { Btn, ChargeTo, field, rs, shownAs, Stat, typed as digits } from "@/components/dept-costs/cost-sheet";
import { Notice, when } from "@/components/dept-costs/dept-costs-client";
import { ask } from "@/lib/ui/ask";
import { useUnsaved } from "@/lib/ui/unsaved";

const n0 = (v: number) => Math.round(v).toLocaleString("en-IN");
const TONE: Record<MonthState, string> = { open: "text-gold", frozen: "text-edgreen", closed: "text-edgreen" };

async function send(body: object): Promise<string | null> {
  try {
    const r = await fetch("/api/dept-costs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), j = await r.json().catch(() => ({}));
    if (r.ok && j.ok) return null;
    return j.error || (r.redirected ? "Your session has ended. Please sign in again in another tab, then return here." : "The request could not be completed. Please try again.");
  } catch { return "The request could not be completed. Please check your connection and try again."; }
}

/** The months that have ended, with their state under the name. */
function MonthHeads({ fy, months, state, width, open = width }: { fy: string; months: number[]; state: Record<number, MonthState>; /** At least, in px. */ width: number; /** Of a month being edited. */ open?: number }) {
  return <>{months.map((m) => <th key={m} className="r" style={{ minWidth: state[m] === "open" ? open : width }} title={monthLabel(fy, m)}>{monthName(m)}<span className={cn("block text-[10.5px] font-semibold", TONE[state[m]])}>{STATE_LABEL[state[m]]}</span></th>)}</>;
}

/** All departments by month, for Finance, the CFO and the Owner. A month is frozen here, and from then on its cost is in the P&L. */
export function MonthOverview({ actor, fy, months, state, freezes, depts, by, ledger, open }: {
  actor: Actor; fy: string; /** Ended, April = 1. */ months: number[]; state: Record<number, MonthState>; freezes: Freeze[]; depts: readonly { id: DeptId; label: string }[];
  by: Map<DeptId, YearRow[]>; /** The ledger's non-payroll cost, April first. */ ledger: number[]; open: (d: DeptId) => void;
}) {
  const router = useRouter(), cur = useCurrency(), C = (v: number) => formatCurrencyLakhs(v, cur);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const rows = depts.map((d) => ({ d, rows: by.get(d.id) ?? [] })).filter((x) => x.rows.length), totalIn = (m: number) => rows.reduce((t, x) => t + sumOf(x.rows, m), 0);
  const ready = months.filter((m) => state[m] === "open" && totalIn(m) > 0), add = (list: number[], f: (m: number) => number) => list.reduce((t, m) => t + f(m), 0);
  const whoFroze = (m: number) => freezes.find((f) => f.fiscal_year === sheetKey(fy, m));

  async function change(list: number[], freeze: boolean) {
    const label = monthsLabel(fy, list), sheet = add(list, totalIn), led = add(list, (m) => ledger[m - 1] ?? 0);
    // A department that has cost this year and none in one of these months may still owe it.
    const owes = rows.flatMap((x) => { const none = list.filter((m) => sumOf(x.rows, m) === 0); return none.length ? [`${x.d.label} (${monthsLabel(fy, none)})`] : []; });
    const yes = await ask(freeze
      ? { title: `Freeze the expenses of ${label}?`, action: "Freeze",
          text: `The P&L will show ${C(sheet)} from these sheets as non payroll cost, in place of ${C(led)} from the ledger. Direct cost goes to its vertical; Mid Office and Support are shared by the Allocation Rules. Only the CFO or the Owner can unfreeze a month.${owes.length ? ` No cost is entered for ${owes.join(", ")}.` : ""}` }
      : { title: `Unfreeze ${label}?`, action: "Unfreeze", danger: true, note: { label: "Reason", required: true },
          text: `Its ${C(sheet)} leaves the P&L, which shows the ledger's non payroll cost of ${C(led)} again until the month is frozen.` });
    if (!yes) return;
    setBusy(true); setMsg(null);
    const err = await send({ action: freeze ? "freeze" : "unfreeze", fy, months: list.map((month) => ({ month, amount_inr: totalIn(month) })), note: yes.note || undefined });
    setMsg(err ? { ok: false, text: err } : { ok: true, text: freeze ? `${label} frozen. The cost is included in each vertical's month-wise P&L.` : `${label} unfrozen. Its expenses can be edited again.` });
    router.refresh(); setBusy(false);
  }

  return (
    <Card><CardBody className="p-0">
      <div className="flex flex-wrap items-start gap-x-6 gap-y-3 px-5 py-4">
        <div className="min-w-[280px] flex-1">
          <h3 className="font-serif text-[18px] font-bold text-navy">Actual expenses month on month, {fy}</h3>
          <p className="mt-0.5 text-[12.5px] text-ink-subtle">Visible to Finance, the CFO and the Owner only. Once a month is frozen, its cost is included in each vertical&apos;s month-wise P&amp;L.</p>
        </div>
        {ready.length > 0 && <Btn main busy={busy} onClick={() => change(ready, true)}>{busy ? "Working…" : `Freeze ${monthsLabel(fy, ready)}`}</Btn>}
      </div>
      {msg && <div className="px-5 pb-4"><Notice ok={msg.ok}>{msg.text}</Notice></div>}
      {!rows.length ? <p className="border-t border-[var(--border)] px-5 py-6 text-[13px] text-ink-muted">No expense is recorded for {fy} yet. Import it from Excel, or open a department to enter it.</p> : (
        <div className="overflow-x-auto">
          <table className="fm-table fm-sheet [&_td.r]:whitespace-nowrap">
            <thead><tr><th className="pin min-w-[130px] sm:min-w-[170px]">Department</th><MonthHeads fy={fy} months={months} state={state} width={84} /><th className="r full" style={{ minWidth: 100 }}>{months.length ? monthsLabel(fy, months) : "Actual"}</th></tr></thead>
            <tbody>
              {rows.map(({ d, rows: r }) => (
                <tr key={d.id}>
                  <td className="pin"><button type="button" onClick={() => open(d.id)} className="text-left text-[13px] font-semibold text-navy hover:underline">{d.label}</button></td>
                  {months.map((m) => { const v = sumOf(r, m); return <td key={m} className="r text-ink-muted">{v > 0 ? C(v) : "—"}</td>; })}
                  <td className="r full font-semibold text-ink">{C(add(months, (m) => sumOf(r, m)))}</td>
                </tr>
              ))}
              <tr className="sum text-navy"><td className="pin text-[13px]">Total</td>{months.map((m) => <td key={m} className="r">{C(totalIn(m))}</td>)}<td className="r full">{C(add(months, totalIn))}</td></tr>
              <tr className="text-ink-subtle"><td className="pin text-[12.5px]">Non payroll cost in the ledger</td>{months.map((m) => <td key={m} className="r">{C(ledger[m - 1] ?? 0)}</td>)}<td className="r full">{C(add(months, (m) => ledger[m - 1] ?? 0))}</td></tr>
              <tr>
                <td className="pin text-[12.5px] text-ink-muted">In the P&amp;L from</td>
                {months.map((m) => {
                  const f = whoFroze(m);
                  return (
                    <td key={m} className="r" title={f ? `Frozen by ${f.by_name ?? "Finance"}, ${when(f.at)}` : undefined}>
                      <span className="block font-sans text-[12px] text-ink">{f ? "These sheets" : "Ledger"}</span>
                      {state[m] === "open" && totalIn(m) > 0 && <button type="button" disabled={busy} aria-label={`Freeze ${monthLabel(fy, m)}`} onClick={() => change([m], true)} className="font-sans text-[11.5px] font-semibold text-navy hover:underline disabled:opacity-50">Freeze</button>}
                      {state[m] === "frozen" && actor.kind === "cfo" && <button type="button" disabled={busy} aria-label={`Unfreeze ${monthLabel(fy, m)}`} onClick={() => change([m], false)} className="font-sans text-[11.5px] font-semibold text-navy hover:underline disabled:opacity-50">Unfreeze</button>}
                    </td>
                  );
                })}
                <td className="r full font-sans text-[12px] text-ink-muted">{months.filter(whoFroze).length} of {months.length} frozen</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </CardBody></Card>
  );
}

/** One department's expenses line by line and month by month. Finance edits them until the month is frozen. */
export default function MonthSheet({ department, fy, months, state, inPl, rows, versions, verticals, onDirty }: {
  department: DeptId; fy: string; months: number[]; state: Record<number, MonthState>; /** The months Finance has frozen. */ inPl: number[]; rows: YearRow[]; /** Of each month's sheet. */ versions: Record<number, number>; verticals: Vertical[]; onDirty: (d: boolean) => void;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [typed, setTyped] = useState<Typed>({});
  const [fresh, setFresh] = useState<NewExpense[]>([]);
  const [dirty, setDirtyState] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [find, setFind] = useState("");
  const setDirty = useCallback((d: boolean) => { setDirtyState(d); onDirty(d); }, [onDirty]);
  useUnsaved(dirty);
  const clear = () => { setTyped({}); setFresh([]); setTried(false); };
  // What was saved stays on screen until the page brings the new figures.
  const seen = useRef(rows);
  useEffect(() => { if (seen.current !== rows && !dirty) { seen.current = rows; clear(); } }, [rows, dirty]);

  const open = months.filter((m) => state[m] === "open"), label = months.length ? monthsLabel(fy, months) : "";
  const q = find.trim().toLowerCase(), names = useMemo(() => new Map(verticals.map((v) => [v.id, v.name])), [verticals]);
  const shown = rows.filter((r) => !q || [r.vendor_name, r.before, r.expense_head].some((x) => x?.toLowerCase().includes(q)));
  const inMonth = (m: number) => sumOf(rows, m, typed) + fresh.reduce((t, r) => t + (Number(r.months[m]) || 0), 0), add = (list: number[]) => list.reduce((t, m) => t + inMonth(m), 0);
  const type = useCallback((key: string, m: number, v: string) => { setTyped((t) => ({ ...t, [key]: { ...t[key], [m]: v } })); setDirty(true); setMsg(null); }, [setDirty]);
  const change = (id: string, patch: Partial<NewExpense>) => { setFresh((l) => l.map((x) => (x.id === id ? { ...x, ...patch } : x))); setDirty(true); setMsg(null); };

  // While editing, a month has room for the longest amount in it.
  const room = !editing ? undefined : 40 + 7.6 * n0(Math.max(1e5, ...rows.flatMap((r) => open.map((m) => amountOf(r, m, typed[r.key]))), ...fresh.flatMap((r) => open.map((m) => Number(r.months[m]) || 0)))).length;

  async function save() {
    setTried(true);
    const bad = fresh.find((r) => newProblem(r));
    if (bad) return setMsg({ ok: false, text: `${bad.vendor_name.trim() || "New expense"}: ${newProblem(bad)!.toLowerCase()}.` });
    const cells = changedCells(rows, typed, open), added = newExpenses(fresh, open);
    if (cells.length + added.length) {
      setBusy(true); setMsg(null);
      const err = await send({ action: "months", department, fy, versions: Object.fromEntries(open.map((m) => [m, versions[m] ?? 0])), cells, added });
      setBusy(false);
      if (err) return setMsg({ ok: false, text: err });
      setMsg({ ok: true, text: "Changes saved." });
      router.refresh();
    }
    setDirty(false); setEditing(false); setTried(false);
  }

  return (
    <div className="space-y-4">
      <Card><CardBody className="py-4">
        <div className="flex flex-wrap items-start gap-x-8 gap-y-4">
          <div className="min-w-[220px]">
            <h3 className="font-serif text-[18px] font-bold text-navy">{deptLabel(department)} · Month on Month</h3>
            <p className="mt-0.5 text-[12.5px] text-ink-subtle">Actual expenses of {fy}. Visible to Finance, the CFO and the Owner only.</p>
          </div>
          <Stat label={label ? `Actual ${label}` : "Actual"} value={rs(add(months))} strong />
          <Stat label="Frozen, in the P&L" value={rs(add(inPl))} />
          <Stat label="Not frozen" value={rs(add(months.filter((m) => !inPl.includes(m))))} />
        </div>
        {!open.length && months.length > 0 && <p className="mt-3 text-[13px] text-ink-muted">{inPl.length === months.length ? "The expenses of every month so far are frozen. The CFO or the Owner can unfreeze a month under All departments." : "Every month so far is frozen, or closed in Month Close, and takes no change."}</p>}
        {msg && <div className="mt-3"><Notice ok={msg.ok}>{msg.text}</Notice></div>}
      </CardBody></Card>

      <Card><CardBody className="p-0">
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-5 py-3.5">
          {editing && <Btn onClick={() => { setFind(""); setFresh((l) => [...l, { id: crypto.randomUUID(), vendor_name: "", expense_head: "", allocation: "common", business_unit_id: null, remarks: null, months: {} }]); setDirty(true); setMsg(null); }}>Add expense</Btn>}
          {rows.length > 12 && <input type="search" aria-label="Find a line" placeholder="Find a vendor or expense" value={find} onChange={(e) => setFind(e.target.value)} className={cn(field, "max-w-[280px] py-1.5")} />}
          <span className="text-[12px] text-ink-subtle">{q ? `${shown.length} of ${rows.length} lines` : `${rows.length} lines`}</span>
          <div className="flex-1" />
          {dirty && <span className="text-[12.5px] font-semibold text-gold">Unsaved changes</span>}
          {editing ? <><Btn busy={busy} onClick={() => { clear(); setDirty(false); setEditing(false); setMsg(null); }}>Cancel</Btn><Btn main busy={busy || !dirty} onClick={save}>{busy ? "Saving…" : "Save changes"}</Btn></>
            : open.length > 0 && <Btn main onClick={() => { setEditing(true); setMsg(null); }}>Edit expenses</Btn>}
        </div>
        {!rows.length && !fresh.length ? <p className="px-6 py-14 text-center text-[13px] text-ink-subtle">No expense is recorded for {fy}. {open.length ? "Select Edit expenses to add one." : ""}</p> : (
          <div className="max-h-[72vh] overflow-auto">
            <table className="fm-table fm-sheet [&_td.r]:whitespace-nowrap">
              <thead><tr><th className="pin min-w-[150px] sm:min-w-[220px]">Vendor and Expenses Head</th><th style={{ minWidth: 120 }}>Charged To</th><MonthHeads fy={fy} months={months} state={state} width={72} open={room} /><th className="r full" style={{ minWidth: 96 }}>{label || "Actual"}</th>{editing && fresh.length > 0 && <th style={{ width: 28 }} />}</tr></thead>
              <tbody>
                {shown.map((r) => <Line key={r.key} row={r} fy={fy} months={months} state={state} typed={typed[r.key]} editing={editing} to={r.allocation === "vertical" ? names.get(r.business_unit_id ?? "") ?? "—" : ALLOCATED_LABEL[r.allocation]} onType={type} spare={editing && fresh.length > 0} />)}
                {fresh.map((r, i) => {
                  const need = tried ? newProblem(r) : null, mark = (on: boolean) => (need && on ? "border-edred" : "");
                  return (
                    <tr key={r.id}>
                      <td className="pin">{editing ? <div className="space-y-1.5">
                        <input aria-label={`Vendor, new expense ${i + 1}`} placeholder="Vendor name" maxLength={200} autoFocus value={r.vendor_name} onChange={(e) => change(r.id, { vendor_name: e.target.value })} className={cn(field, "py-1.5", mark(!r.vendor_name.trim()))} />
                        <input aria-label={`Expenses head, new expense ${i + 1}`} list="dm-heads" placeholder="Expenses head" maxLength={200} value={r.expense_head} onChange={(e) => change(r.id, { expense_head: e.target.value })} className={cn(field, "py-1.5 text-[12.5px]", mark(!r.expense_head.trim()))} />
                      </div> : <><div className="text-[13px] font-semibold leading-snug text-ink">{r.vendor_name}</div><div className="text-[12px] text-ink-subtle">{r.expense_head}</div></>}</td>
                      <td>{editing ? <ChargeTo compact label={`Charged to, new expense ${i + 1}`} row={r} verticals={verticals} onChange={(p) => change(r.id, p)} /> : <span className="text-[12.5px] text-ink-muted">{r.allocation === "vertical" ? names.get(r.business_unit_id ?? "") : ALLOCATED_LABEL[r.allocation]}</span>}</td>
                      {months.map((m) => <td key={m} className="r text-ink-muted">{editing && state[m] === "open" ? <Amount label={`${monthLabel(fy, m)}, new expense ${i + 1}`} value={r.months[m] ?? ""} onChange={(v) => change(r.id, { months: { ...r.months, [m]: v } })} /> : Number(r.months[m]) > 0 ? n0(Number(r.months[m])) : "—"}</td>)}
                      <td className="r full font-semibold text-ink">{n0(months.reduce((t, m) => t + (Number(r.months[m]) || 0), 0))}</td>
                      {editing && <td><button type="button" aria-label={`Remove new expense ${i + 1}`} title="Remove" onClick={() => setFresh((l) => l.filter((x) => x.id !== r.id))} className="px-2 py-1 text-[15px] text-ink-subtle hover:text-edred">×</button></td>}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot><tr><td className="pin text-[13px] text-navy">Total{q ? ", all lines" : ""}</td><td />{months.map((m) => <td key={m} className="r">{n0(inMonth(m))}</td>)}<td className="r full text-navy">{n0(add(months))}</td>{editing && fresh.length > 0 && <td />}</tr></tfoot>
            </table>
            <datalist id="dm-heads">{[...new Set([...rows.map((r) => r.expense_head), ...EXPENSE_HEADS])].map((v) => <option key={v} value={v} />)}</datalist>
          </div>
        )}
      </CardBody></Card>
    </div>
  );
}

function Amount({ label, value, placeholder = "0", onChange }: { label: string; value: string; placeholder?: string; onChange: (v: string) => void }) {
  return <input aria-label={label} inputMode="decimal" placeholder={placeholder} value={shownAs(value)} onChange={(e) => { const v = digits(e.target.value); if (v !== null) onChange(v); }} className={cn(field, "px-2 py-1.5 text-right font-mono")} />;
}

/** One line. Only the line that is typed in is drawn again. */
const Line = memo(function Line({ row: r, fy, months, state, typed, editing, to, onType, spare }: {
  row: YearRow; fy: string; months: number[]; state: Record<number, MonthState>; typed?: Record<number, string>; editing: boolean; to: string; onType: (key: string, m: number, v: string) => void; /** A last column for the remove button of new lines. */ spare: boolean;
}) {
  return (
    <tr>
      <td className="pin"><div className="text-[13px] font-semibold leading-snug text-ink">{r.vendor_name}</div><div className="text-[12px] leading-snug text-ink-subtle">{r.expense_head}{r.added ? ` · Added in ${fy}` : ""}</div></td>
      <td className="text-[12.5px] text-ink-muted">{to}</td>
      {months.map((m) => {
        const v = amountOf(r, m, typed);
        return <td key={m} className="r text-ink-muted">{editing && state[m] === "open"
          ? <Amount label={`${monthLabel(fy, m)}, ${r.vendor_name}`} value={typed?.[m] ?? (v ? String(v) : "")} onChange={(x) => onType(r.key, m, x)} />
          : v ? n0(v) : "—"}</td>;
      })}
      <td className="r full font-semibold text-ink">{n0(months.reduce((t, m) => t + amountOf(r, m, typed), 0))}</td>
      {spare && <td />}
    </tr>
  );
});
