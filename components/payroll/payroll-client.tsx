"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Card } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import PageHeader from "@/components/ui/page-header";
import Stat, { Stats } from "@/components/ui/stat";
import { PercentInput } from "@/components/ui/amount-input";
import { Btn, rs } from "@/components/dept-costs/cost-sheet";
import { Notice } from "@/components/dept-costs/dept-costs-client";
import PayrollYearTable from "@/components/payroll/year-table";
import PayrollMonthTable from "@/components/payroll/month-table";
import PayrollMakeUp from "@/components/payroll/make-up";
import { formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import { headings } from "@/lib/dept-costs/one-sheet";
import { monthsLabel } from "@/lib/dept-costs/model";
import { asShown, changed, ctc, figures, fromLedger, headroom, linesOf, monthKeys, ofRevenue, only, PARTS, periodLabel, put, putToDate, restKey, type Part, type Pay, type PayrollYear, type Row, type Typed } from "@/lib/payroll/model";
import { ask } from "@/lib/ui/ask";
import { sendTo } from "@/lib/ui/send";
import { askToLeave, useUnsaved } from "@/lib/ui/unsaved";

/** What is being entered: this year's AOP, the actual to date, the months left, next year's AOP, or the actual by month. */
export type Entering = "aop" | "ytd" | "rest" | "next" | "months";
const EXCEL = "rounded-lg border border-[var(--border)] bg-card px-3.5 py-2 text-[12.5px] font-semibold text-ink-muted hover:border-navy hover:text-navy disabled:opacity-50";
const percent = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(1)}%`);

export default function PayrollClient({ data: d, years, unfreezes }: { data: PayrollYear; /** Years whose actual can be entered. */ years: string[]; /** The CFO and the Owner. */ unfreezes: boolean }) {
  const router = useRouter(), cur = useCurrency(), C = (v: number) => formatCurrencyLakhs(v, cur), h = headings(d.fy, d.next, d.last);
  const [monthly, setMonthly] = useState(false), [split, setSplit] = useState(false), [part, setPart] = useState<Part | "ctc">("ctc");
  const [entering, setEntering] = useState<Entering | null>(null), [typed, setState] = useState<Typed>({}), [open, setOpen] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null), [uplift, setUplift] = useState(8), file = useRef<HTMLInputElement>(null);
  const [kept, setKept] = useState(false); // saved, and the page has not brought the new figures yet
  // Cells pasted together follow one another before the page is drawn again, so each builds on the last.
  const held = useRef<Typed>({}), setTyped = useCallback((next: Typed | ((t: Typed) => Typed)) => { held.current = typeof next === "function" ? next(held.current) : next; setState(held.current); }, []);
  const f = useMemo(() => figures(d, typed), [d, typed]), dirty = useMemo(() => !kept && changed(d, typed).length > 0, [d, typed, kept]);
  useUnsaved(dirty);
  const seen = useRef(d);
  useEffect(() => { if (seen.current === d) return; seen.current = d; setKept(false); setTyped((t) => only(t, changed(d, t))); }, [d, setTyped]);

  const periods: Record<Entering, string[]> = { aop: [d.fy], ytd: monthKeys(d, d.last), rest: [restKey(d.fy)], next: [d.next], months: monthKeys(d) };
  /** Why nothing can be typed there. */
  const shut = (e: Entering) => { const p = periods[e], why = p.map((k) => d.shut[k] ?? null); return !p.length ? "No month has a payroll yet. Enter it under Month on Month." : why.every(Boolean) ? (p.length > 1 ? "Every month so far is frozen or closed, and takes no change." : why[0]) : null; };
  const say = (ok: boolean, text: string) => setMsg({ ok, text });
  const leave = async (go: () => void) => { if (dirty && !(await askToLeave())) return; setTyped({}); setEntering(null); setMsg(null); go(); };

  const type = useCallback((id: string, column: string, p: Part, v: number) => {
    setMsg(null); setKept(false);
    if (column !== "ytd") return setTyped((t) => put(t, column, id, p, v));
    const r = putToDate(d, held.current, id, p, v);
    if ("typed" in r) setTyped(r.typed);
    else setMsg({ ok: false, text: `${d.rows.find((x) => x.id === id)?.name}: ${rs(r.least)} of it is in months that are frozen or closed, so the amount cannot be lower.` });
  }, [d, setTyped]);

  async function save() {
    const list = changed(d, typed);
    if (!list.length) { setTyped({}); setEntering(null); return; }
    if (list.includes(d.fy) && !(await ask({ title: `Change the ${d.fy} payroll AOP in MIS?`, action: "Save", text: `The payroll AOP becomes ${C(ctc(f.sum("aop")))}, in place of ${C(ctc(figures(d).sum("aop")))}, in equal amounts every month. Every P&L, Cost Control and the dashboard follow.` }))) return;
    setBusy(true); setMsg(null);
    const r = await sendTo("/api/payroll", { action: "save", sheets: list.map((period) => ({ period, version: d.entries[period]?.version ?? 0, lines: linesOf(d, f, period) })) });
    setBusy(false);
    if (r.error) return say(false, r.error);
    setKept(true); setEntering(null);
    say(true, list.some((p) => / M\d\d$/.test(p)) ? "Payroll saved. The actual is included in the P&L once its month is frozen, under Month on Month." : "Payroll saved.");
    router.refresh();
  }
  async function clear(list: string[]) {
    const label = list.length > 1 ? monthsLabel(d.fy, list.map((k) => Number(k.slice(-2)))) : periodLabel(list[0]), year = list[0] === d.fy;
    if (!(await ask({ title: `Clear the payroll entered for ${label}?`, action: "Clear", danger: true, text: year ? "The AOP in MIS keeps its present amount." : / M\d\d$/.test(list[0]) ? "The page shows the payroll in the ledger again." : "The amounts entered are removed." }))) return;
    setBusy(true); setMsg(null);
    const r = await sendTo("/api/payroll", { action: "save", sheets: list.map((period) => ({ period, version: d.entries[period].version, lines: null })) });
    setBusy(false);
    if (r.error) return say(false, r.error);
    setTyped({}); setEntering(null); say(true, `The payroll entered for ${label} was cleared.`); router.refresh();
  }
  async function freeze(list: number[], on: boolean) {
    const label = monthsLabel(d.fy, list), total = (m: number) => d.rows.reduce((t, r) => t + ctc(f.month(m, r.id)), 0), sum = (of: (m: number) => number) => list.reduce((t, m) => t + of(m), 0);
    const yes = await ask(on
      ? { title: `Freeze the payroll of ${label}?`, action: "Freeze", text: `The P&L will show ${C(sum(total))} from this page, in place of ${C(sum((m) => d.ledger[m - 1]))} in the ledger. Each vertical carries its own payroll; Mid Office, Support and Management are shared by the Allocation Rules. Only the CFO or the Owner can unfreeze a month.` }
      : { title: `Unfreeze the payroll of ${label}?`, action: "Unfreeze", danger: true, note: { label: "Reason", required: true }, text: `Its ${C(sum(total))} leaves the P&L, which shows the ${C(sum((m) => d.ledger[m - 1]))} in the ledger again until the month is frozen.` });
    if (!yes) return;
    setBusy(true); setMsg(null);
    const r = await sendTo("/api/payroll", { action: on ? "freeze" : "unfreeze", fy: d.fy, months: list.map((month) => ({ month, amount_inr: total(month) })), note: yes.note || undefined });
    setBusy(false); say(!r.error, r.error ?? (on ? `${label} frozen. The payroll is included in each vertical's month-wise P&L.` : `${label} unfrozen. Its payroll can be edited again.`)); router.refresh();
  }
  async function upload(chosen: File) {
    const form = new FormData(); form.append("file", chosen); form.append("fy", d.fy);
    setBusy(true); setMsg(null);
    const r = await sendTo<{ typed: Typed; note: string }>("/api/payroll/read", form);
    setBusy(false);
    if (r.error) return say(false, r.error);
    const list = changed(d, r.typed), first = (["next", "aop", "rest", "ytd"] as Entering[]).find((e) => periods[e].some((p) => list.includes(p)));
    if (!list.length) return say(true, "The file holds the same payroll as this page. Nothing to save.");
    setKept(false); setTyped(r.typed); setSplit(true); setMonthly(!first); setEntering(first ?? "months"); setPart("fixed");
    say(true, `${r.note} Review the amounts, then select Save.`);
  }
  /** A block copied from Excel, from the cell it is pasted in. */
  function paste(e: React.ClipboardEvent, put: (row: number, column: number, v: string) => void) {
    const at = (e.target as HTMLElement).closest<HTMLElement>("td[data-row]")?.dataset, lines = e.clipboardData.getData("text").replace(/\r?\n$/, "").split(/\r?\n/).map((l) => l.split("\t"));
    if (!at || (lines.length < 2 && lines[0].length < 2)) return;
    e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur();
    lines.forEach((l, i) => l.forEach((v, j) => put(Number(at.row) + i, Number(at.column) + j, v)));
  }

  const sums = { aop: f.sum("aop"), ytd: f.sum("ytd"), total: f.sum("total"), next: f.sum("next") }, joiners = Object.values(d.joiners).reduce((t, v) => t + v, 0);
  const mix = (p: Pay) => (ctc(p) ? `Fixed ${percent(p.fixed / ctc(p))}, variable ${percent(p.variable / ctc(p))}` : "Not entered yet");
  const ratio = ofRevenue(ctc(sums.total), d.revenue.year[""]), planned = ofRevenue(ctc(sums.aop), d.revenue.aop[""]), room = headroom(d, f);
  const why = entering && shut(entering), stored = entering ? periods[entering].filter((p) => d.entries[p] && !d.shut[p]) : [], missing = Array.from({ length: d.ended - d.last }, (_, i) => d.last + i + 1);
  const ledger = entering === "months" || entering === "ytd" ? fromLedger(d).filter((k) => periods[entering].includes(k)) : [];
  const ready = monthKeys(d).flatMap((k, i) => (d.entries[k] && !d.shut[k] ? [i + 1] : []));
  const start = () => { setMsg(null); setEntering(monthly ? "months" : f.planned || shut("next") ? "aop" : "next"); if (monthly && part === "ctc") setPart("fixed"); };
  const fill = () => { setKept(false); setTyped((t) => d.rows.filter((r) => !ctc(f.of.next(r.id))).reduce((x, r) => { const y = f.of.total(r.id), by = 1 + uplift / 100; return ctc(y) ? put(put(x, d.next, r.id, "fixed", Math.round(y.fixed * by)), d.next, r.id, "variable", Math.round(y.variable * by)) : x; }, t)); };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Payroll Cost" subtitle="By vertical: fixed pay plus variable pay is the total CTC"
        right={
          <div className="flex max-w-full flex-shrink-0 flex-wrap items-center gap-2 sm:justify-end">
            {years.length > 1 && <Choice label="Year" value={d.fy} options={years.map((y) => ({ id: y, label: y }))} onChange={(y) => y !== d.fy && leave(() => router.push(`/salary-costs?year=${y.slice(3, 7)}`))} />}
            <Choice label="View" value={monthly ? "month" : "year"} options={[{ id: "year", label: "Full Year" }, { id: "month", label: "Month on Month" }]} onChange={(v) => v !== (monthly ? "month" : "year") && leave(() => setMonthly(v === "month"))} />
            <button type="button" disabled={busy} onClick={() => file.current?.click()} className={EXCEL}>Upload Excel</button>
            <a href={`/api/export/payroll-xlsx?year=${d.fy.slice(3, 7)}`} download className={EXCEL}>Download Excel</a>
            <input ref={file} type="file" accept=".xlsx" hidden aria-label="Payroll file" onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ""; if (x) upload(x); }} />
          </div>
        }
      />

      <Stats>
        <Stat label={h.aop} value={C(ctc(sums.aop))} sub={mix(sums.aop)} />
        <Stat label={h.ytd} value={C(ctc(sums.ytd))} sub={mix(sums.ytd)} />
        <Stat label={h.total} value={C(ctc(sums.total))} sub={d.last < 12 ? `${h.rest} ${C(ctc(f.sum("rest")))}, ${f.entered(restKey(d.fy)) ? "as entered" : "estimated"}` : "Actual"} />
        <Stat label={h.next} value={f.planned ? C(ctc(sums.next)) : "—"} sub={!f.planned ? "Not entered yet" : joiners > 0 ? `Plus ${C(joiners)} for new joiners` : mix(sums.next)} />
        <Stat label="Payroll to Revenue" value={percent(ratio)} tone={room !== null && room < 0 ? "red" : undefined} sub={room === null ? `AOP ${percent(planned)}` : `AOP ${percent(planned)}. ${room < 0 ? `${C(-room)} ahead of revenue` : `Headroom ${C(room)}`}`} />
      </Stats>

      <Card>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-3.5">
          <div className="min-w-[240px] flex-1">
            <h3 className="font-serif text-[18px] font-semibold text-ink">{monthly ? `Payroll month on month, ${d.fy}` : "Payroll by vertical"}</h3>
            <p className="mt-0.5 text-[12.5px] text-ink-subtle">{monthly ? "Once a month is frozen, its payroll is included in each vertical's month-wise P&L." : `Select a vertical to see what its payroll is made of. ${missing.length ? `The payroll of ${monthsLabel(d.fy, missing)} is not recorded yet.` : ""}`}</p>
          </div>
          {dirty && <span className="text-[12.5px] font-semibold text-gold">Unsaved changes</span>}
          {monthly && <Choice label="Show" value={part} options={entering ? PARTS : [{ id: "ctc" as Part | "ctc", label: "Total CTC" }, ...PARTS]} onChange={(v) => setPart(v)} />}
          {!entering && !monthly && <Choice label="Show" value={split ? "split" : "ctc"} options={[{ id: "ctc", label: "Total CTC" }, { id: "split", label: "Fixed + Variable" }]} onChange={(v) => setSplit(v === "split")} />}
          {!entering && monthly && ready.length > 0 && <Btn busy={busy} onClick={() => freeze(ready, true)}>{`Freeze ${monthsLabel(d.fy, ready)}`}</Btn>}
          {!entering ? <Btn main busy={busy} onClick={start}>Edit payroll</Btn> : <><Btn busy={busy} onClick={() => { setTyped({}); setEntering(null); setMsg(null); }}>Cancel</Btn><Btn main busy={busy || !dirty} onClick={save}>{busy ? "Saving…" : "Save"}</Btn></>}
        </div>
        {entering && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--border-2)] px-5 py-3">
            {!monthly && <Choice label="Enter" value={entering} options={[{ id: "aop", label: h.aop }, { id: "ytd", label: h.ytd }, ...(d.last < 12 && !shut("rest") ? [{ id: "rest" as const, label: `${h.rest} Estimate` }] : []), { id: "next", label: h.next }]} onChange={(v) => { setEntering(v); setMsg(null); }} />}
            <span className="min-w-[220px] flex-1 text-[12.5px] text-ink-muted">
              {why ?? (entering === "ytd" ? `In rupees, for ${h.notes.ytd}. The amount is placed in the months that are not frozen.` : entering === "aop" ? "In rupees, for the full year. It replaces the payroll AOP in MIS." : entering === "rest" ? `In rupees, for ${h.rest}. Used for Total ${d.fy} on this page.` : entering === "next" ? `In rupees, for the full year. New joiners are entered in AOP Builder and come on top.` : "In rupees. Months that are not frozen can be edited.")} {!why && "Cells copied from Excel can be pasted."}
            </span>
            {entering === "next" && !why && <span className="inline-flex items-center gap-2 text-[12.5px] text-ink-muted">{h.total} plus <PercentInput label="Increase in percent" value={uplift} min={-50} max={100} onChange={setUplift} /> % <Btn onClick={fill}>Fill empty rows</Btn></span>}
            {ledger.length > 0 && <button type="button" disabled={busy} onClick={() => { setKept(false); setMsg(null); setTyped((t) => asShown(d, t, ledger)); }} className="text-[12.5px] font-semibold text-navy hover:underline disabled:opacity-50">{`Enter ${monthsLabel(d.fy, ledger.map((k) => Number(k.slice(-2))))} as in the ledger`}</button>}
            {stored.length > 0 && <button type="button" disabled={busy} onClick={() => clear(stored)} className="text-[12.5px] font-semibold text-navy hover:underline disabled:opacity-50">Clear entered amounts</button>}
          </div>
        )}
        {msg && <div className="px-5 pb-4"><Notice ok={msg.ok}>{msg.text}</Notice></div>}
        {monthly
          ? <PayrollMonthTable d={d} f={f} part={part} entering={!!entering} type={type} paste={paste} open={setOpen} busy={busy || !!entering} unfreezes={unfreezes} freeze={freeze} />
          : <PayrollYearTable d={d} f={f} h={h} split={split} entering={why ? null : entering} type={type} paste={paste} open={setOpen} />}
      </Card>
      {open && <PayrollMakeUp d={d} f={f} h={h} row={open} onClose={() => setOpen(null)} />}
    </div>
  );
}
