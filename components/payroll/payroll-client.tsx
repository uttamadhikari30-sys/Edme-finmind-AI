"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ActualAhead from "@/components/dept-costs/actual-ahead";
import BookChoice from "@/components/dept-costs/book-choice";
import { Card } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import PageHeader from "@/components/ui/page-header";
import Stat, { Stats } from "@/components/ui/stat";
import { PercentInput } from "@/components/ui/amount-input";
import { Btn } from "@/components/dept-costs/cost-sheet";
import { Notice } from "@/components/dept-costs/dept-costs-client";
import PayrollYearTable from "@/components/payroll/year-table";
import PayrollMonthTable from "@/components/payroll/month-table";
import PayrollMakeUp from "@/components/payroll/make-up";
import { formatCurrencyLakhs, useCurrency } from "@/lib/currency";
import { headings } from "@/lib/dept-costs/one-sheet";
import { baseYear, monthLabel, monthsLabel, uploadFrom, type Book } from "@/lib/dept-costs/model";
import { asShown, changed, ctc, figures, fromLedger, headroom, linesOf, monthKeys, ofRevenue, only, PARTS, periodLabel, put, putToDate, restKey, type Part, type Pay, type PayrollYear, type Row, type Typed } from "@/lib/payroll/model";
import { ask } from "@/lib/ui/ask";
import { sendTo } from "@/lib/ui/send";
import { askToLeave, useUnsaved } from "@/lib/ui/unsaved";
import SharedBy from "@/components/allocation/shared-by";
import type { PageRules } from "@/lib/allocation/model";

/** What is being entered: this year's AOP, the actual to date, the months left, next year's AOP, or the actual by month. */
export type Entering = "aop" | "ytd" | "rest" | "next" | "months";
const EXCEL = "rounded-lg border border-[var(--border)] bg-card px-3.5 py-2 text-[12.5px] font-semibold text-ink-muted hover:border-navy hover:text-navy disabled:opacity-50";
const percent = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(1)}%`);

export default function PayrollClient({ data: d, today, years, book, of, unfreezes, rules }: {
  data: PayrollYear; today: string; /** On offer: AOP and actual. */ years: Record<Book, string[]>; /** What is open first, and the year of each. */ book: Book; of: Record<Book, string>; /** The CFO and the Owner. */ unfreezes: boolean; /** What common payroll is shared by. */ rules: PageRules;
}) {
  const router = useRouter(), cur = useCurrency(), C = (v: number) => formatCurrencyLakhs(v, cur), h = headings(d.fy, d.next, d.last);
  const [shows, setShows] = useState(book), [yearOf, setYearOf] = useState(of), fy = yearOf[shows], monthly = shows === "actual";
  /** Next year's AOP beside this year; otherwise this year alone. */
  const planning = !monthly && fy === d.next, ahead = monthly && (fy !== d.fy || !d.ended);
  const [split, setSplit] = useState(false), [part, setPart] = useState<Part | "ctc">("ctc");
  const [entering, setEntering] = useState<Entering | null>(null), [typed, setState] = useState<Typed>({}), [open, setOpen] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null), [uplift, setUplift] = useState(8), file = useRef<HTMLInputElement>(null);
  const [kept, setKept] = useState(false); // saved, and the page has not brought the new figures yet
  const [sent, setSent] = useState(false); // what is typed came with a file of the actual
  // Cells pasted together follow one another before the page is drawn again, so each builds on the last.
  const held = useRef<Typed>({}), setTyped = useCallback((next: Typed | ((t: Typed) => Typed)) => { held.current = typeof next === "function" ? next(held.current) : next; setState(held.current); }, []);
  const f = useMemo(() => figures(d, typed), [d, typed]), dirty = useMemo(() => !kept && changed(d, typed).length > 0, [d, typed, kept]);
  useUnsaved(dirty);
  const seen = useRef(d);
  useEffect(() => { if (seen.current === d) return; seen.current = d; setKept(false); setTyped((t) => only(t, changed(d, t))); }, [d, setTyped]);

  const periods: Record<Entering, string[]> = { aop: [d.fy], ytd: monthKeys(d, d.last), rest: [restKey(d.fy)], next: [d.next], months: monthKeys(d) };
  /** Why nothing can be typed there. */
  const shut = (e: Entering) => { const p = periods[e], why = p.map((k) => d.shut[k] ?? null); return !p.length ? "No month has a payroll yet. Enter it under Actual." : why.every(Boolean) ? (p.length > 1 ? "Every month so far is frozen or closed, and takes no change." : why[0]) : null; };
  const say = (ok: boolean, text: string) => setMsg({ ok, text });
  const stop = () => { setTyped({}); setEntering(null); setSent(false); setMsg(null); };
  const leave = async (go: () => void) => { if (dirty && !(await askToLeave())) return; stop(); go(); };
  /** Another book or year. A year whose figures are not here is opened by its address. */
  const show = (to: Book, year = yearOf[to]) => leave(() => { if (baseYear(today, to, year) === d.fy) { setShows(to); setYearOf((y) => ({ ...y, [to]: year })); } else router.push(`/salary-costs?view=${to}&year=${year.slice(3, 7)}`); });

  const type = useCallback((id: string, column: string, p: Part, v: number) => {
    setMsg(null); setKept(false);
    if (column !== "ytd") return setTyped((t) => put(t, column, id, p, v));
    const r = putToDate(d, held.current, id, p, v);
    if ("typed" in r) setTyped(r.typed);
    else setMsg({ ok: false, text: `${d.rows.find((x) => x.id === id)?.name}: ${formatCurrencyLakhs(r.least, cur)} of it is in months that are frozen or closed, so the amount cannot be lower.` });
  }, [d, cur, setTyped]);

  const payOf = (m: number) => d.rows.reduce((t, r) => t + ctc(f.month(m, r.id)), 0), monthNo = (k: string) => Number(k.slice(-2));
  /** What freezing these months does to the P&L. */
  const inPl = (list: number[]) => `The P&L will show ${C(list.reduce((t, m) => t + payOf(m), 0))} from this page, in place of ${C(list.reduce((t, m) => t + d.ledger[m - 1], 0))} in the ledger. Each vertical carries its own payroll; Mid Office, Support and Management are shared by the Allocation Rules. Only the CFO or the Owner can unfreeze a month.`;
  const send = (list: number[], on: boolean, note?: string) => sendTo("/api/payroll", { action: on ? "freeze" : "unfreeze", fy: d.fy, months: list.map((month) => ({ month, amount_inr: payOf(month) })), note });

  /** `then`: months to freeze once they are saved. */
  async function save(then: number[] = []) {
    const list = changed(d, typed), label = then.length ? monthsLabel(d.fy, then) : "";
    if (!list.length) return stop();
    if (then.length && !(await ask({ title: `Save and freeze the payroll of ${label}?`, action: "Save and Freeze", text: inPl(then) }))) return;
    if (list.includes(d.fy) && !(await ask({ title: `Change the ${d.fy} payroll AOP in MIS?`, action: "Save", text: `The payroll AOP becomes ${C(ctc(f.sum("aop")))}, in place of ${C(ctc(figures(d).sum("aop")))}, in equal amounts every month. Every P&L, Cost Control and the dashboard follow.` }))) return;
    setBusy(true); setMsg(null);
    const r = await sendTo("/api/payroll", { action: "save", sheets: list.map((period) => ({ period, version: d.entries[period]?.version ?? 0, lines: linesOf(d, f, period) })) }), z = !r.error && then.length ? await send(then, true) : {};
    setBusy(false);
    if (r.error) return say(false, r.error);
    setKept(true); setEntering(null); setSent(false);
    if (z.error) say(false, `The payroll is saved. It is not frozen: ${z.error}`);
    else say(true, then.length ? `${label} saved and frozen. The payroll is in every vertical's month-wise P&L.` : list.some((p) => / M\d\d$/.test(p)) ? `Payroll saved. The actual is included in the P&L once its month is frozen${monthly ? "" : ", under Actual"}.` : "Payroll saved.");
    router.refresh();
  }
  async function clear(list: string[]) {
    const label = list.length > 1 ? monthsLabel(d.fy, list.map((k) => Number(k.slice(-2)))) : periodLabel(list[0]), year = list[0] === d.fy;
    if (!(await ask({ title: `Clear the payroll entered for ${label}?`, action: "Clear", danger: true, text: year ? "The AOP in MIS keeps its present amount." : / M\d\d$/.test(list[0]) ? "The page shows the payroll in the ledger again." : "The amounts entered are removed." }))) return;
    setBusy(true); setMsg(null);
    const r = await sendTo("/api/payroll", { action: "save", sheets: list.map((period) => ({ period, version: d.entries[period].version, lines: null })) });
    setBusy(false);
    if (r.error) return say(false, r.error);
    stop(); say(true, `The payroll entered for ${label} was cleared.`); router.refresh();
  }
  async function freeze(list: number[], on: boolean) {
    const label = monthsLabel(d.fy, list), sum = (of: (m: number) => number) => list.reduce((t, m) => t + of(m), 0);
    const yes = await ask(on
      ? { title: `Freeze the payroll of ${label}?`, action: "Freeze", text: inPl(list) }
      : { title: `Unfreeze the payroll of ${label}?`, action: "Unfreeze", danger: true, note: { label: "Reason", required: true }, text: `Its ${C(sum(payOf))} leaves the P&L, which shows the ${C(sum((m) => d.ledger[m - 1]))} in the ledger again until the month is frozen.` });
    if (!yes) return;
    setBusy(true); setMsg(null);
    const r = await send(list, on, yes.note || undefined);
    setBusy(false); say(!r.error, r.error ?? (on ? `${label} frozen. The payroll is included in each vertical's month-wise P&L.` : `${label} unfrozen. Its payroll can be edited again.`)); router.refresh();
  }
  async function upload(chosen: File) {
    const form = new FormData(); form.append("file", chosen); form.append("fy", d.fy); if (monthly) form.append("actual", "yes");
    setBusy(true); setMsg(null);
    const r = await sendTo<{ typed: Typed; note: string }>("/api/payroll/read", form);
    setBusy(false);
    if (r.error) return say(false, r.error);
    const list = changed(d, r.typed), first = (["next", "aop", "rest"] as Entering[]).find((e) => periods[e].some((p) => list.includes(p)));
    if (!list.length) return say(true, /\. ./.test(r.note!) ? `${r.note} There is nothing else to save.` : "The file holds the same payroll as this page. Nothing to save.");
    // Next year's AOP is on the page that plans it, and the months are under Actual.
    const to: Book = first ? "aop" : "actual", year = first === "next" ? d.next : d.fy;
    setKept(false); setTyped(r.typed); setSplit(true); setShows(to); if (to !== shows || first === "next") setYearOf((y) => ({ ...y, [to]: year })); setEntering(first ?? "months"); setPart(first ? "fixed" : "ctc"); setSent(!first);
    say(true, `${r.note} ${first ? "Review the amounts, then select Save." : "Check the amounts, then save them. Freezing a month brings it into the P&L."}`);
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
  const start = () => { setMsg(null); setSent(false); setEntering(monthly ? "months" : !planning || f.planned || shut("next") ? "aop" : "next"); if (monthly && part === "ctc") setPart("fixed"); };
  const frozen = monthKeys(d).flatMap((k, i) => (d.entries[k]?.frozen ? [i + 1] : [])), over = ctc(sums.total) - ctc(sums.aop);
  /** Months of the file that can be frozen with the save. */
  const lands = sent ? changed(d, typed).filter((k) => / M\d\d$/.test(k)).map(monthNo).filter((m) => payOf(m) > 0) : [];
  const fill = () => { setKept(false); setTyped((t) => d.rows.filter((r) => !ctc(f.of.next(r.id))).reduce((x, r) => { const y = f.of.total(r.id), by = 1 + uplift / 100; return ctc(y) ? put(put(x, d.next, r.id, "fixed", Math.round(y.fixed * by)), d.next, r.id, "variable", Math.round(y.variable * by)) : x; }, t)); };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Payroll Cost"
        right={
          <div className="flex max-w-full flex-shrink-0 flex-wrap items-center gap-2 sm:justify-end">
            <BookChoice years={years} book={shows} fy={fy} onBook={(b) => show(b)} onYear={(y) => show(shows, y)} />
            <a href={`/api/export/payroll-xlsx?year=${(monthly ? fy : d.fy).slice(3, 7)}${monthly ? "&actual=1" : ""}`} download className={EXCEL}>{monthly ? "Download Template" : "Download Excel"}</a>
            <button type="button" disabled={busy || ahead} title={ahead ? `${monthLabel(fy, 1)} can be uploaded from ${uploadFrom(fy, 1)}` : undefined} onClick={() => file.current?.click()} className={EXCEL}>{monthly ? "Upload Actual" : "Upload Excel"}</button>
            <input ref={file} type="file" accept=".xlsx" hidden aria-label="Payroll file" onChange={(e) => { const x = e.target.files?.[0]; e.target.value = ""; if (x) upload(x); }} />
          </div>
        }
      />

      <SharedBy part="pay" book={shows} fy={fy} today={today} rules={rules} label={{ mid: "Mid Office payroll", support: "Support and Management payroll" }} />

      {ahead ? <ActualAhead fy={fy} holds="It starts with every vertical by its code, then Mid Office, Support and Management, each with fixed and variable pay." /> : <>
      <Stats>
        <Stat mark="aop" label={h.aop} value={C(ctc(sums.aop))} sub={mix(sums.aop)} />
        <Stat label={h.ytd} value={C(ctc(sums.ytd))} sub={mix(sums.ytd)} />
        <Stat mark="act" label={h.total} value={C(ctc(sums.total))} sub={d.last < 12 ? `${h.rest} ${C(ctc(f.sum("rest")))}, ${f.entered(restKey(d.fy)) ? "as entered" : "estimated"}` : "Actual"} />
        {planning ? <Stat mark="hi" label={h.next} value={f.planned ? C(ctc(sums.next)) : "—"} sub={!f.planned ? "Not entered yet" : joiners > 0 ? `Plus ${C(joiners)} for new joiners` : mix(sums.next)} />
          : monthly ? <Stat label="Frozen, in the P&L" value={C(frozen.reduce((t, m) => t + payOf(m), 0))} sub={`${frozen.length} of ${d.ended} ${d.ended > 1 ? "months" : "month"}`} />
          : <Stat label="Against AOP" value={`${over > 0 ? "+" : over < 0 ? "−" : ""}${C(Math.abs(over))}`} tone={over > 0 ? "red" : over < 0 ? "green" : undefined} sub={ctc(sums.aop) ? `${percent(Math.abs(over) / ctc(sums.aop))} ${over > 0 ? "above" : "below"} the AOP` : "No AOP"} />}
        <Stat label="Payroll to Revenue" value={percent(ratio)} tone={room !== null && room < 0 ? "red" : undefined} sub={room === null ? `AOP ${percent(planned)}` : `AOP ${percent(planned)}. ${room < 0 ? `${C(-room)} ahead of revenue` : `Headroom ${C(room)}`}`} />
      </Stats>

      <Card>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-5 py-3.5">
          <div className="min-w-[240px] flex-1">
            <h3 className="font-serif text-[18px] font-semibold text-ink">{monthly ? `Actual payroll month on month, ${d.fy}` : planning ? "Payroll by vertical" : `Payroll by vertical, AOP ${d.fy}`}</h3>
            <p className="mt-0.5 text-[12.5px] text-ink-subtle">{monthly ? "Once a month is frozen, its payroll is included in each vertical's month-wise P&L." : `Select a vertical to see what its payroll is made of. ${missing.length ? `The payroll of ${monthsLabel(d.fy, missing)} is not recorded yet.` : ""}`}</p>
          </div>
          {dirty && <span className="text-[12.5px] font-semibold text-gold">Unsaved changes</span>}
          {monthly && <Choice label="Show" value={part} options={entering && !sent ? PARTS : [{ id: "ctc" as Part | "ctc", label: "Total CTC" }, ...PARTS]} onChange={(v) => setPart(v)} />}
          {!entering && !monthly && <Choice label="Show" value={split ? "split" : "ctc"} options={[{ id: "ctc", label: "Total CTC" }, { id: "split", label: "Fixed + Variable" }]} onChange={(v) => setSplit(v === "split")} />}
          {!entering && monthly && ready.length > 0 && <Btn busy={busy} onClick={() => freeze(ready, true)}>{`Freeze ${monthsLabel(d.fy, ready)}`}</Btn>}
          {!entering ? <Btn main busy={busy} onClick={start}>Edit payroll</Btn> : <><Btn busy={busy} onClick={stop}>Cancel</Btn><Btn main={!lands.length} busy={busy || !dirty} onClick={() => save()}>{busy ? "Saving…" : lands.length ? "Save without freezing" : "Save"}</Btn>{lands.length > 0 && <Btn main busy={busy || !dirty} onClick={() => save(lands)}>{`Save and Freeze ${monthsLabel(d.fy, lands)}`}</Btn>}</>}
        </div>
        {entering && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--border-2)] px-5 py-3">
            {!monthly && <Choice label="Enter" value={entering} options={[{ id: "aop", label: h.aop }, { id: "ytd", label: h.ytd }, ...(d.last < 12 && !shut("rest") ? [{ id: "rest" as const, label: `${h.rest} Estimate` }] : []), ...(planning ? [{ id: "next" as const, label: h.next }] : [])]} onChange={(v) => { setEntering(v); setMsg(null); }} />}
            <span className="min-w-[220px] flex-1 text-[12.5px] text-ink-muted">
              {why ?? (entering === "ytd" ? `In rupees, for ${h.notes.ytd}. The amount is placed in the months that are not frozen.` : entering === "aop" ? "In rupees, for the full year. It replaces the payroll AOP in MIS." : entering === "rest" ? `In rupees, for ${h.rest}. Used for Total ${d.fy} on this page.` : entering === "next" ? `In rupees, for the full year. New joiners are entered in AOP Builder and come on top.` : part === "ctc" ? "Select Fixed Pay or Variable Pay to change an amount." : "In rupees. Months that are not frozen can be edited.")} {!why && (entering !== "months" || part !== "ctc") && "Cells copied from Excel can be pasted."}
            </span>
            {entering === "next" && !why && <span className="inline-flex items-center gap-2 text-[12.5px] text-ink-muted">{h.total} plus <PercentInput label="Increase in percent" value={uplift} min={-50} max={100} onChange={setUplift} /> % <Btn onClick={fill}>Fill empty rows</Btn></span>}
            {ledger.length > 0 && <button type="button" disabled={busy} onClick={() => { setKept(false); setMsg(null); setTyped((t) => asShown(d, t, ledger)); }} className="text-[12.5px] font-semibold text-navy hover:underline disabled:opacity-50">{`Enter ${monthsLabel(d.fy, ledger.map((k) => Number(k.slice(-2))))} as in the ledger`}</button>}
            {stored.length > 0 && <button type="button" disabled={busy} onClick={() => clear(stored)} className="text-[12.5px] font-semibold text-navy hover:underline disabled:opacity-50">Clear entered amounts</button>}
          </div>
        )}
        {msg && <div className="px-5 pb-4"><Notice ok={msg.ok}>{msg.text}</Notice></div>}
        {monthly
          ? <PayrollMonthTable d={d} f={f} part={part} entering={!!entering} type={type} paste={paste} open={setOpen} busy={busy || !!entering} unfreezes={unfreezes} freeze={freeze} />
          : <PayrollYearTable d={d} f={f} h={h} planning={planning} split={split} entering={why ? null : entering} type={type} paste={paste} open={setOpen} />}
      </Card>
      {open && <PayrollMakeUp d={d} f={f} h={h} row={open} onClose={() => setOpen(null)} />}
      </>}
    </div>
  );
}
