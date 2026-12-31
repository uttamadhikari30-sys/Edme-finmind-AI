"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, Search, X } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import PLHeadStatement, { BAND_H, BandHead, cellColor, cellText, fileName } from "@/components/pl/pl-head-statement";
import { useCurrency } from "@/lib/currency";
import { exportTableToCSV, exportTableToPDF } from "@/lib/export";
import { restOf, totalName, type Structure } from "@/lib/groups";
import { ask, fromQuery, namesOf, tidy, toQuery, type Answer, type Show, type Spec, type View } from "@/lib/pl/ask";
import { firstOf, forLine, groupsOf, isNext, LINES, mainOf, monthly, monthsOf, plEngine, showLabel, sideBySide, titleOf, twice, whenOf, type Block } from "@/lib/pl/group-pl";
import type { CostOverride } from "@/lib/pl/head-data";
import { headCell, type HeadBand } from "@/lib/pl/head-render";
import { HEAD_ROWS } from "@/lib/pl/head-structure";
import { frozenNote } from "@/lib/pl/month-cost";
import type { PaperImpact } from "@/lib/pl/paper";
import { cn } from "@/lib/utils";

const PICK = "max-w-[280px] cursor-pointer rounded-md border-b-2 border-navy/40 bg-transparent px-1 py-0.5 text-[14px] font-semibold text-navy outline-none hover:border-navy focus:border-navy";
const QUIET = "inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-card px-3 py-1.5 text-[12.5px] font-semibold text-ink hover:border-navy hover:text-navy";
const VIEWS: [View, string][] = [["side", "Side by side"], ["summary", "Summary"], ["months", "Month by month"]];
type Saved = { name: string; query: string };
const KEEP = "fm_pl_saved";
const readSaved = (): Saved[] => { try { const v = JSON.parse(localStorage.getItem(KEEP) ?? "[]"); return Array.isArray(v) ? v.filter((x) => typeof x?.name === "string" && typeof x?.query === "string") : []; } catch { return []; } };

/** Any P&L that is asked for: in words, or by the choices in the sentence below them. The two are the same thing. */
export default function PlBuilderClient({ structure: s, cost, aop, impact, query, canEdit }: {
  structure: Structure; cost: CostOverride; /** The year the AOP is compared with, where it is not this one. */ aop?: CostOverride; impact: PaperImpact;
  /** The address: a question (`ask`) or the choices themselves. */ query: string; canEdit: boolean;
}) {
  const currency = useCurrency(), e = useMemo(() => plEngine(s, cost, impact, aop), [s, cost, impact, aop]);
  const books = { fy: e.fy, nextFy: e.years.fy, prior: e.prior, latest: Math.max(0, e.closed.length - 1) }, first = useMemo((): { text: string; spec: Spec; answer: Answer | null } => {
    const q = new URLSearchParams(query), text = q.get("ask") ?? "", spec = fromQuery(q, s);
    if (!e.closed.length && !q.get("period")) spec.period = "fy"; // nothing is posted yet
    if (!text) return { text, spec, answer: null };
    const a = ask(text, s, books, spec);
    return { text, spec: a.spec, answer: a };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [spec, put] = useState(first.spec), [text, setText] = useState(first.text), [answer, setAnswer] = useState<Answer | null>(first.answer);
  const [trial, setTrial] = useState(Object.keys(first.spec.moves).length > 0), [who, setWho] = useState(""), [saved, setSaved] = useState<Saved[]>([]), [said, setSaid] = useState(""), [span, setSpan] = useState(false);
  const table = useRef<HTMLDivElement>(null);
  useEffect(() => setSaved(readSaved()), []);
  useEffect(() => { window.history.replaceState(null, "", `?${toQuery(spec)}`); }, [spec]);
  useEffect(() => { if (!said) return; const t = setTimeout(() => setSaid(""), 4000); return () => clearTimeout(t); }, [said]);

  const set = (patch: Partial<Spec>) => { put(tidy({ ...spec, ...patch })); setAnswer(null); };
  const question = (q: string) => { setText(q); if (!q.trim()) return; const a = ask(q, s, books, spec); setAnswer(a); if (a.understood) put(a.spec); };

  const grouping = groupsOf(s, spec.by, spec.moves), months = monthsOf(spec.period, cost), names = useMemo(() => namesOf(s).filter((n) => n.units.length), [s]), nameOf = (key: string) => names.find((n) => n.key === key)?.name ?? s.verticals.find((v) => v.code === key)?.name ?? key;
  const side = useMemo(() => sideBySide(e, s, spec), [e, s, spec]);
  const toggle = (b: Block) => { const id = b.id; const now = spec.open.includes("*") ? side.sets.filter((x) => x.b.opens).map((x) => x.b.id) : spec.open; set({ open: b.open ? now.filter((x) => x !== id) : [...now, id] }); };
  const bands: HeadBand[] = side.sets.map(({ b, cols }) => ({ key: b.id, name: b.name, note: b.note, span: cols.length, sum: b.kind === "total" || b.open, toggle: b.opens ? () => toggle(b) : undefined, open: b.open }));
  const title = titleOf(spec, s, e), double = twice(side.sets.map((x) => x.b)), empty = !side.sets.length;

  const examples = [
    ...s.groupings.filter((g) => g.id !== "company").slice(0, 3).map((g) => (g.id === "md" ? "By Managing Director" : g.groups.map((x) => x.name).join(", "))),
    `${s.groupings[0]?.groups.find((g) => g.units.length)?.name ?? s.verticals[0]?.name ?? "Company"} month by month`, ...(e.years.fy !== e.fy ? ["Next year's AOP with paper impact"] : []), "Summary for the full year",
  ];
  const save = () => { const next = [{ name: title, query: toQuery(spec) }, ...saved.filter((x) => x.name !== title)].slice(0, 12); setSaved(next); try { localStorage.setItem(KEEP, JSON.stringify(next)); setSaid("Saved on this computer."); } catch { setSaid("This browser does not allow saving."); } };
  const drop = (name: string) => { const next = saved.filter((x) => x.name !== name); setSaved(next); try { localStorage.setItem(KEEP, JSON.stringify(next)); } catch { /* storage is blocked */ } };
  const link = async () => { try { await navigator.clipboard.writeText(`${window.location.origin}/pl-builder?${toQuery(spec)}`); setSaid(s.only ? "Link copied. Each reader sees it for the verticals of their own login." : "Link copied. It opens this P&L for anyone with access."); } catch { setSaid("Copy the address of this page to share this P&L."); } };

  const blocks = side.sets.map((x) => x.b), chosen = blocks.find((b) => b.id === who) ?? firstOf(side.sets)?.b;
  const quarter = (i: number) => [0, 1, 2].map((m) => m + 3 * i).join();
  const when = (p: string) => whenOf(spec, e, p); // next year's AOP has the months of next year, and no latest month
  const periods = [...(isNext(spec) ? [] : [["ftm", `Latest month (${when("ftm")})`], ["ytd", `Year to date (${when("ytd")})`]]), ["fy", when("fy")]], quarters = [0, 1, 2, 3].map((i) => [quarter(i), `Q${i + 1} (${when(quarter(i))})`]), singles = (cost.books?.months ?? []).map((_, i) => [String(i), when(String(i))]);
  const known = [...periods, ...quarters, ...singles].some(([v]) => v === spec.period), range = [months[0] ?? 0, months[months.length - 1] ?? 0];
  const fromTo = (a: number, b: number) => set({ period: Array.from({ length: Math.max(a, b) - a + 1 }, (_, i) => a + i).join() });

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className="space-y-3">
          <form onSubmit={(ev) => { ev.preventDefault(); question(text); }} className="flex flex-wrap items-center gap-2">
            <label className="flex min-w-[240px] flex-1 items-center gap-2.5 rounded-xl border border-[var(--border)] bg-card px-3.5 py-2.5 focus-within:border-navy">
              <Search className="h-4 w-4 shrink-0 text-ink-subtle" aria-hidden />
              <span className="sr-only">Ask for a P&amp;L</span>
              <input value={text} onChange={(ev) => setText(ev.target.value)} placeholder={`Ask for a P&L, such as: ${s.only ? s.verticals.slice(0, 2).map((v) => v.name).join(" and ") : "Retail and Reinsurance"}, April to September, actual against AOP`} className="w-full bg-transparent text-[14.5px] text-ink outline-none placeholder:text-ink-subtle" />
            </label>
            <button className="rounded-xl bg-navy px-5 py-2.5 text-[13.5px] font-semibold text-white">Create P&amp;L</button>
          </form>
          <div className="flex flex-wrap items-center gap-1.5">
            {examples.map((x) => <button key={x} type="button" onClick={() => question(x)} className="rounded-full border border-[var(--border)] px-3 py-1 text-[12px] text-ink-muted hover:border-navy hover:text-navy">{x}</button>)}
          </div>
          {answer && (!answer.understood || answer.unknown.length > 0 || answer.notes.length > 0) && (
            <div role="status" className="space-y-0.5 text-[13px] text-ink-muted">
              {!answer.understood && !answer.notes.length ? <p>Nothing in this question matches a business, a person, a period or a figure. The P&amp;L below has not changed.</p> : answer.unknown.length > 0 && <p>Not understood: {answer.unknown.join(", ")}.{answer.understood && " The rest is shown below."}</p>}
              {answer.notes.map((n) => <p key={n}>{n}</p>)}
              {!answer.understood && answer.notes.length > 0 && <p>The P&amp;L below has not changed.</p>}
            </div>
          )}
          {saved.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[12px]">
              <span className="text-ink-subtle">Saved</span>
              {saved.map((x) => (
                <span key={x.name} className="inline-flex items-center rounded-full border border-[var(--border)] bg-card">
                  <button type="button" onClick={() => { put(fromQuery(new URLSearchParams(x.query), s)); setAnswer(null); setText(""); }} className="max-w-[340px] truncate py-1 pl-3 pr-1 font-semibold text-navy hover:underline">{x.name}</button>
                  <button type="button" onClick={() => drop(x.name)} aria-label={`Remove ${x.name}`} className="p-1 pr-2 text-ink-subtle hover:text-ink"><X className="h-3 w-3" aria-hidden /></button>
                </span>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardBody className="space-y-3">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-2 text-[14px] text-ink">
            <span>P&amp;L {spec.pick.length ? "of" : "by"}</span>
            {spec.pick.length > 0 && spec.pick.map((k) => <Chip key={k} name={nameOf(k)} drop={() => set({ pick: spec.pick.filter((x) => x !== k) })} />)}
            {spec.pick.length ? (
              <button type="button" onClick={() => set({ pick: [] })} className="text-[12.5px] font-semibold text-navy hover:underline">Show all</button>
            ) : (
              <select aria-label="Columns" value={spec.by} onChange={(ev) => { setWho(""); set({ by: ev.target.value, open: [], moves: {} }); }} className={PICK}>
                {s.groupings.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
                <option value="vertical">Vertical</option><option value="total">{totalName(s) ?? "Company total"}</option>
              </select>
            )}
            <span>for</span>
            <select aria-label="Period" value={span ? "range" : spec.period} disabled={spec.show === "paper" && spec.view !== "months"} onChange={(ev) => { setSpan(ev.target.value === "range"); if (ev.target.value !== "range") set({ period: ev.target.value }); }} className={PICK}>
              {!known && !span && <option value={spec.period}>{when(spec.period)}</option>}
              {periods.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
              <optgroup label="Quarter">{quarters.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</optgroup>
              <optgroup label="Month">{singles.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</optgroup>
              <option value="range">Choose months</option>
            </select>
            {span && (
              <span className="inline-flex items-baseline gap-1.5">
                <select aria-label="From" value={range[0]} onChange={(ev) => fromTo(Number(ev.target.value), range[1])} className={PICK}>{singles.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select>
                <span>to</span>
                <select aria-label="To" value={range[1]} onChange={(ev) => fromTo(range[0], Number(ev.target.value))} className={PICK}>{singles.map(([v, n]) => <option key={v} value={v} disabled={Number(v) < range[0]}>{n}</option>)}</select>
              </span>
            )}
            <span>showing</span>
            <select aria-label="Figures" value={spec.show} onChange={(ev) => { const show = ev.target.value as Show, ahead = (x: Show) => x === "plan" || x === "paper"; set({ show, ...(ahead(show) !== ahead(spec.show) ? { period: ahead(show) ? "fy" : e.closed.length ? "ytd" : "fy" } : {}) }); setSpan(false); }} className={cn(PICK, "max-w-[min(400px,100%)]")}>
              {(["actual-aop", "actual", "aop", ...(e.prior ? ["actual-py"] : []), "plan", "paper"] as Show[]).map((x) => <option key={x} value={x}>{showLabel(x, e, months)}</option>)}
            </select>
            {spec.except.length > 0 && <><span>without</span>{spec.except.map((k) => <Chip key={k} name={nameOf(k)} drop={() => set({ except: spec.except.filter((x) => x !== k) })} />)}</>}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="View" className="inline-flex rounded-lg border border-[var(--border)] p-0.5">
              {VIEWS.map(([v, n]) => <button key={v} type="button" aria-pressed={spec.view === v} onClick={() => set({ view: v })} className={cn("rounded-md px-3 py-1 text-[12.5px] font-semibold", spec.view === v ? "bg-navy text-white" : "text-ink-muted hover:text-navy")}>{n}</button>)}
            </div>
            {blocks.some((b) => b.opens) && spec.view !== "months" && <button type="button" aria-pressed={spec.open.length > 0} onClick={() => set({ open: spec.open.length ? [] : ["*"] })} className={QUIET}>{spec.open.length ? "Totals only" : "Show verticals"}</button>}
            <select aria-label="Add to this P&L" value="" onChange={(ev) => ev.target.value && set({ pick: [...spec.pick, ev.target.value] })} className={cn(QUIET, "max-w-[190px] cursor-pointer")}>
              <option value="">{spec.pick.length ? "Add" : "Select only"}</option>
              {[...new Set(names.map((n) => n.kind))].map((kind) => <optgroup key={kind} label={kind}>{names.filter((n) => n.kind === kind && !spec.pick.includes(n.key)).map((n) => <option key={n.key} value={n.key}>{n.name}</option>)}</optgroup>)}
            </select>
            <select aria-label="Leave out a vertical" value="" onChange={(ev) => ev.target.value && set({ except: [...spec.except, ev.target.value] })} className={cn(QUIET, "max-w-[170px] cursor-pointer")}>
              <option value="">Leave out</option>
              {s.verticals.filter((v) => !spec.except.includes(v.code)).map((v) => <option key={v.code} value={v.code}>{v.name}</option>)}
            </select>
            {grouping && !spec.pick.length && <button type="button" aria-expanded={trial} onClick={() => setTrial(!trial)} className={cn(QUIET, trial && "border-navy text-navy")}>Try another structure</button>}
          </div>
        </CardBody>
      </Card>

      {trial && grouping && !spec.pick.length && <Trial s={s} spec={spec} e={e} months={months} set={set} canEdit={canEdit} />}

      <Card>
        <CardHeader title={title} right={
          <div className="flex flex-wrap items-center gap-2">
            <span role="status" className="text-[12.5px] text-ink-muted">{said}</span>
            {spec.view === "months" && blocks.length > 1 && chosen && <select aria-label="P&L of" value={chosen.id} onChange={(ev) => setWho(ev.target.value)} className={PICK}>{blocks.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}
            <button type="button" onClick={save} className={QUIET}>Save</button>
            <button type="button" onClick={link} className={QUIET}>Copy link</button>
            <a href={`/api/export/pl-builder?${toQuery(spec)}`} download className="inline-flex items-center rounded-lg border border-edgreen/40 bg-edgreen/[0.06] px-3 py-1.5 text-[12.5px] font-semibold text-edgreen hover:bg-edgreen/[0.12]">Excel</a>
            <button type="button" onClick={() => exportTableToCSV(title, table.current?.querySelector("table") ?? null)} className={QUIET}>CSV</button>
            <button type="button" onClick={() => exportTableToPDF(title, table.current?.querySelector("table") ?? null)} className={QUIET}>PDF</button>
          </div>
        } />
        <div ref={table}>
          {empty ? <p className="px-5 py-12 text-center text-[14px] text-ink-muted">Every vertical of this choice is left out. Take one back, or select another business.</p>
            : spec.view === "side" ? <PLHeadStatement columns={side.columns} currency={currency} bands={bands} />
            : spec.view === "months" ? <PLHeadStatement columns={monthly(e, chosen, spec, months)} currency={currency} />
            : <Summary side={side} bands={bands} currency={currency} />}
        </div>
      </Card>

      <p className="px-2 text-[12px] text-ink-subtle">
        Each figure is the same as on P&amp;L Statement, added up for the verticals of a business. A period with a month still open shows the Latest Estimate.
        {double.length > 0 && ` ${double.map((u) => s.verticals.find((v) => v.id === u)?.name).join(", ")} ${double.length === 1 ? "is" : "are"} in more than one column; the total counts ${double.length === 1 ? "it" : "them"} once.`}
        {" "}{frozenNote(cost.books)} Numbers are in {currency.code}.
      </p>
    </div>
  );
}

function Chip({ name, drop }: { name: string; drop: () => void }) {
  return <span className="inline-flex items-center gap-0.5 rounded-full bg-navy-50 py-0.5 pl-2.5 pr-1 text-[13px] font-semibold text-navy">{name}<button type="button" onClick={drop} aria-label={`Remove ${name}`} className="rounded-full p-0.5 hover:bg-navy/10"><X className="h-3 w-3" aria-hidden /></button></span>;
}

/** One line for each business, the main lines of the P&L across. */
function Summary({ side, bands, currency }: { side: ReturnType<typeof sideBySide>; bands: HeadBand[]; currency: ReturnType<typeof useCurrency> }) {
  const rows = LINES.map((l) => ({ ...l, row: HEAD_ROWS.find((r) => r.code === l.code)! })), cols = side.sets[0]?.cols ?? [];
  return (
    <div className="max-h-[76vh] overflow-auto">
      <table className="fm-table">
        <thead>
          <tr>
            <th rowSpan={2} className="left-0 min-w-[190px] align-bottom" style={{ zIndex: 6 }}>Business</th>
            {rows.map((l) => <BandHead key={l.code} band={{ key: l.code, name: l.name, span: cols.length }} />)}
          </tr>
          <tr>{rows.flatMap((l) => cols.map((c, i) => <th key={l.code + c.key} className={`r min-w-[92px] ${i ? "" : "border-l border-[var(--border)]"}`} style={{ top: BAND_H, whiteSpace: "normal" }}>{c.label}</th>))}</tr>
        </thead>
        <tbody>
          {side.sets.map(({ b, cols: mine }, at) => {
            const strong = b.kind === "total" || b.open, name = <><span className={cn("text-[13px]", strong ? "font-bold text-navy" : b.level ? "text-ink-muted" : "font-semibold text-ink")}>{b.name}</span>{b.note && <span className="block text-[11px] text-ink-subtle">{b.note}</span>}</>, t = bands[at]?.toggle;
            return (
              <tr key={b.id} className={strong ? "bg-navy-50/50" : ""}>
                <td data-text={fileName(b)} className="sticky left-0 z-[2] border-r border-[var(--border-2)] bg-card" style={{ ...(b.level > 0 && { paddingLeft: 34 }), ...(strong && { background: "color-mix(in srgb, rgb(var(--navy-50-rgb)) 50%, rgb(var(--surface-rgb)))" }) }}>{t ? <button type="button" onClick={t} aria-expanded={!!b.open} className="flex items-start gap-2 text-left hover:underline"><span aria-hidden className="mt-0.5 font-mono text-[13px] font-bold leading-none text-navy">{b.open ? "−" : "+"}</span><span>{name}</span></button> : name}</td>
                {rows.flatMap((l) => mine.map((c, i) => { const cell = headCell(forLine(c, l.code), l.row); return <td key={l.code + c.key} className={cn("r font-mono", cellColor(cell, strong ? "font-bold text-navy" : "text-ink"), !i && "border-l border-[var(--border)]")}>{cellText(cell, currency)}</td>; }))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Verticals are put in another group, and the P&L follows at once. Nothing is saved. */
function Trial({ s, spec, e, months, set, canEdit }: { s: Structure; spec: Spec; e: ReturnType<typeof plEngine>; months: number[]; set: (p: Partial<Spec>) => void; canEdit: boolean }) {
  const now = groupsOf(s, spec.by, spec.moves)!, was = groupsOf(s, spec.by)!, all = s.verticals.map((v) => v.id), held = useRef(""), [over, setOver] = useState("-");
  const ahead = isNext(spec), ds = ahead ? "aop_plan" as const : spec.show === "aop" ? "mis_aop" as const : mainOf(e, months).ds;
  const of = (units: string[]) => e.head({ id: "", name: "", units, level: 0, kind: "group" }, ds, months, ahead);
  const home = (id: string) => was.groups.find((g) => g.units.includes(id))?.id ?? "";
  const move = (code: string, to: string) => { const v = s.verticals.find((x) => x.code === code); if (!v) return; const moves = { ...spec.moves }; if (home(v.id) === to) delete moves[code]; else moves[code] = to; set({ moves }); };
  const n = Object.keys(spec.moves).length, columns = [...now.groups.map((g) => ({ id: g.id, name: g.name, units: g.units, was: was.groups.find((x) => x.id === g.id)!.units })), { id: "", name: now.rest, units: now.left, was: restOf(was, all) }].filter((g) => g.id || g.units.length || n);
  return (
    <Card>
      <CardHeader title={`Try another structure · ${now.name}`} right={<span className="text-[12.5px] text-ink-muted">{showLabel(spec.show, e, months)} · {whenOf(spec, e)}</span>} />
      <CardBody className="space-y-3">
        <p className="text-[13px] text-ink-muted">Drag a vertical to another group, or select the group in its list. The P&amp;L below follows at once. Nothing is saved{n > 0 ? "." : ", and approvals do not change."}</p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {columns.map((g) => {
            const a = of(g.units), b = of(g.was), d = a.EBITDA - b.EBITDA;
            return (
              <div key={g.id || "rest"} onDragOver={(ev) => { ev.preventDefault(); setOver(g.id); }} onDragLeave={() => setOver("-")} onDrop={(ev) => { ev.preventDefault(); setOver("-"); move(held.current || ev.dataTransfer.getData("text/plain"), g.id); held.current = ""; }}
                className={cn("rounded-xl border p-3 transition", over === g.id ? "border-navy bg-navy-50" : "border-[var(--border)] bg-card")}>
                <p className="text-[13.5px] font-bold text-ink">{g.name}</p>
                <p className="mt-0.5 text-[12px] text-ink-muted">Revenue <Money v={a.REV_TOTAL} /></p>
                <p className="text-[12px] text-ink-muted">EBITDA <Money v={a.EBITDA} />{Math.abs(d) > 0.5 && <span className={d > 0 ? "text-edgreen" : "text-ink"}> (<Money v={d} plus />)</span>}</p>
                <ul className="mt-2.5 space-y-1.5">
                  {g.units.map((id) => { const v = s.verticals.find((x) => x.id === id)!, moved = spec.moves[v.code] !== undefined; return (
                    <li key={id} draggable onDragStart={(ev) => { held.current = v.code; ev.dataTransfer.setData("text/plain", v.code); ev.dataTransfer.effectAllowed = "move"; }} className={cn("flex cursor-grab items-center gap-2 rounded-lg border px-2.5 py-1.5 active:cursor-grabbing", moved ? "border-navy bg-navy-50" : "border-[var(--border)] bg-[rgb(var(--surface-2-rgb))]")}>
                      <span className="min-w-0 flex-1 truncate text-[12.5px] font-semibold text-ink">{v.name}{v.team && <span className="font-normal text-ink-subtle"> · {v.team}</span>}</span>
                      <span className="relative h-4 w-4 shrink-0 rounded text-ink-muted focus-within:ring-1 focus-within:ring-navy">
                        <ChevronDown className="h-4 w-4" aria-hidden />
                        <select aria-label={`Group of ${v.name}`} title="Move to another group" value={g.id} onChange={(ev) => move(v.code, ev.target.value)} className="absolute inset-0 cursor-pointer opacity-0">
                          {now.groups.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}<option value="">{now.rest}</option>
                        </select>
                      </span>
                    </li>
                  ); })}
                  {g.units.length === 0 && <li className="rounded-lg border border-dashed border-[var(--border)] px-2.5 py-2 text-[12px] text-ink-subtle">No vertical</li>}
                </ul>
              </div>
            );
          })}
        </div>
        {n > 0 && (
          <div className="flex flex-wrap items-center gap-3 text-[13px]">
            <span className="font-semibold text-ink">{n} {n === 1 ? "vertical is" : "verticals are"} in another group than on record.</span>
            <button type="button" onClick={() => set({ moves: {} })} className={QUIET}>Back to the structure on record</button>
            {canEdit && <Link href={spec.by === "company" ? "/business-units" : "/reporting-structure"} className="font-semibold text-navy hover:underline">Change it on record</Link>}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
