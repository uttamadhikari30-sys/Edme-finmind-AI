"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import Stat, { Stats } from "@/components/ui/stat";
import { AmountInput, PercentInput } from "@/components/ui/amount-input";
import { AOP_CONV_THRESHOLD, brokerageBefore, isCommitted, lineBrokerage, paperImpact } from "@/lib/aop/economics";
import { applyFile, CARRY_GROWTH, change, FROM_LIST, lineKey, MONTHS_LEFT, NEW, newLine, renewable, sameName, tidy, yearPremium, type PlanLine } from "@/lib/aop/plan-line";
import { followsPaper, PAPER_CAPS, paperPct } from "@/lib/aop/paper-caps";
import { downloadBlob } from "@/lib/export";
import { useUnsaved } from "@/lib/ui/unsaved";
import { cn } from "@/lib/utils";

export type ProductOpt = { id: string; code: string; name: string; brokerage_pct: number };
type Message = { ok: boolean; text: string; list?: string[] };

const BOX = "rounded-md border border-[var(--border)] bg-card px-2 py-1.5 text-[12.5px] text-ink outline-none focus:border-navy";
const QUIET = "rounded-lg border border-[var(--border)] bg-card px-3 py-1.5 text-[12.5px] font-semibold text-navy hover:border-navy disabled:opacity-60";
const signed = (v: number) => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`;
const many = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const read = async (res: Response) => res.json().catch(() => ({ error: "The server did not respond. Please try again." }));

/** Next year's revenue plan of a vertical, client by client. It starts from this year's business
 *  in the policy list; only next year's figures are typed. */
export default function AopBuilderClient({ years, verticalName, businessUnitId, initialLines, spare, products, base, canEdit, firstDraft }: {
  /** The year before, this year, and the year being planned. */ years: [string, string, string]; verticalName: string; businessUnitId: string; initialLines: PlanLine[];
  /** This year's and last year's clients that are not in the plan. */ spare: PlanLine[];
  products: ProductOpt[]; /** This year's Latest Estimate revenue, which growth is measured on. */ base: number; canEdit: boolean;
  /** Nothing is saved yet: the lines are a proposal. */ firstDraft: boolean;
}) {
  const [last, now, next] = years, router = useRouter();
  const [lines, setLines] = useState(initialLines), [saved, setSaved] = useState(initialLines), [removed, setRemoved] = useState<PlanLine[]>([]);
  const [find, setFind] = useState(""), [product, setProduct] = useState(""), [months, setMonths] = useState(false), [growth, setGrowth] = useState(CARRY_GROWTH);
  const [adding, setAdding] = useState(false), [draft, setDraft] = useState({ client: "", product: products[0]?.id ?? "", premium: 0 });
  const [busy, setBusy] = useState<"" | "save" | "file">(""), [msg, setMsg] = useState<Message | null>(null), file = useRef<HTMLInputElement>(null);
  useUnsaved(lines !== saved);
  const edit = (f: (ls: PlanLine[]) => PlanLine[], say: Message | null = null) => { setLines(f); setMsg(say); };
  const set = (at: number, patch: Partial<PlanLine>) => edit((ls) => ls.map((l, i) => (i === at ? change(l, patch) : l)));

  const inPlan = new Set(lines.map(lineKey)), left = [...spare, ...removed.filter((r) => !spare.some((s) => lineKey(s) === lineKey(r)))].filter((l) => !inPlan.has(lineKey(l)));
  const rows = lines.map((l, i) => ({ l, i })).filter(({ l }) => (!product || l.product_line_id === product) && (!find || sameName(l.client).includes(sameName(find))));
  const growing = rows.filter(({ l }) => l.basis === "renewal" && renewable(l) > 0), filtered = rows.length !== lines.length;

  const total = useMemo(() => {
    const t = { year: 0, lost: 0, premium: 0, normal: 0, committed: 0, pipeline: 0, paper: 0 };
    for (const l of lines) {
      t.year += yearPremium(l); t.lost += l.lost ?? 0; t.premium += l.planned_premium;
      if (isCommitted(l)) { t.normal += brokerageBefore(l); t.committed += lineBrokerage(l); t.paper += paperImpact(l); } else t.pipeline += lineBrokerage(l);
    }
    return t;
  }, [lines]);
  const onBase = base > 0 && total.committed > 0 ? ((total.committed - base) / base) * 100 : null;

  // The paper caps the rate of a product. A line takes the cap by itself; a percentage of one's own can be typed for one line, or here for a product.
  const byProduct = useMemo(() => {
    const m = new Map<string, { code: string; lines: number; before: number; impact: number; pct: number | null; auto: boolean }>();
    for (const l of lines) {
      const had = m.get(l.product_line_id), p = had ?? { code: l.product, lines: 0, before: 0, impact: 0, pct: l.irdai_pct, auto: true };
      if (!followsPaper(l)) p.auto = false;
      if (had && had.pct !== l.irdai_pct) p.pct = null; // its lines differ
      p.lines++;
      if (isCommitted(l)) { p.before += brokerageBefore(l); p.impact += paperImpact(l); }
      m.set(l.product_line_id, p);
    }
    return [...m].sort((a, b) => b[1].before - a[1].before);
  }, [lines]);
  const followPaper = (id?: string) => edit((ls) => ls.map((l) => (!id || l.product_line_id === id ? { ...l, irdai_pct: paperPct(l) } : l)));

  function grow() {
    const at = new Set(growing.map((r) => r.i));
    edit((ls) => ls.map((l, i) => (at.has(i) ? change(l, { planned_premium: tidy(renewable(l) * (1 + growth / 100)) }) : l)),
      { ok: true, text: `${many(at.size, "renewal is", "renewals are")} set to ${now} premium ${growth < 0 ? "less" : "plus"} ${Math.abs(growth)}%. Save the plan to keep this.` });
  }
  function remove(at: number) {
    const l = lines[at];
    setRemoved((r) => [l, ...r]);
    edit((ls) => ls.filter((_, i) => i !== at));
  }
  function addClient(e: React.FormEvent) {
    e.preventDefault();
    const name = draft.client.replace(/\s+/g, " ").trim(), p = products.find((x) => x.id === draft.product), same = (l: PlanLine) => sameName(l.client) === sameName(name);
    if (!name || !p) return setMsg({ ok: false, text: name ? "Choose a product." : "Enter the client name." });
    if (lines.some((l) => same(l) && l.product_line_id === p.id)) return setMsg({ ok: false, text: `${name} already has ${p.name} in the plan.` });
    const had = left.find((l) => same(l) && l.product_line_id === p.id), known = [...lines, ...left].find(same);
    const line = change(had ?? newLine(known?.client ?? name, p, p.brokerage_pct, known ? known.client_id : NEW + name), draft.premium > 0 ? { planned_premium: draft.premium } : {});
    edit((ls) => [line, ...ls], { ok: true, text: `${line.client} is added. Save the plan to keep it.` });
    setDraft({ ...draft, client: "", premium: 0 }); setFind(""); setProduct("");
  }

  async function download() {
    setBusy("file"); setMsg(null);
    const res = await fetch("/api/aop/plan-file", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ vertical: verticalName, lines }) }).catch(() => null);
    setBusy("");
    if (!res?.ok) return setMsg({ ok: false, text: res ? (await read(res)).error : "The file could not be prepared. Please try again." });
    downloadBlob(await res.blob(), `${verticalName} ${next} client plan.xlsx`);
  }
  async function upload(f: File) {
    setBusy("file"); setMsg(null);
    const body = new FormData(); body.append("file", f);
    const res = await fetch("/api/aop/plan-file", { method: "POST", body }).catch(() => null), out = res ? await read(res) : { error: "The file could not be sent. Please try again." };
    setBusy(""); if (file.current) file.current.value = "";
    if (!out.ok) return setMsg({ ok: false, text: out.errors ? "The file was not used. Correct these rows and upload it again." : out.error, list: out.errors });
    const done = applyFile(lines, left, out.rows, (id) => products.find((p) => p.id === id)?.brokerage_pct ?? 0);
    if (!done.added && !done.changed) return setMsg({ ok: true, text: "The file matches the plan. Nothing was changed." });
    edit(() => done.lines, { ok: true, text: `${[done.changed && `${many(done.changed, "line")} changed`, done.added && `${many(done.added, "line")} added`].filter(Boolean).join(" and ")} from the file. Check the plan and save it.` });
  }
  async function save() {
    const sent = lines;
    setBusy("save"); setMsg(null);
    const res = await fetch("/api/aop/save-plan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fiscal_year: next, business_unit_id: businessUnitId, lines: sent }) }).catch(() => null);
    const out = res ? await read(res) : { error: "The plan could not be sent. Please try again." };
    setBusy("");
    if (!out.ok) return setMsg({ ok: false, text: out.error });
    // Clients that were new now have a place in the client list.
    const fix = (l: PlanLine) => (l.client_id?.startsWith(NEW) ? { ...l, client_id: out.ids[NEW + sameName(l.client_id.slice(NEW.length))] ?? l.client_id } : l), done = sent.map(fix);
    setSaved(done); setLines((cur) => (cur === sent ? done : cur.map(fix)));
    setMsg({ ok: true, text: `The plan is saved with ${many(out.lines, "line")}.` });
    router.refresh();
  }

  const typed = (l: PlanLine, i: number, k: (typeof FROM_LIST)[number], what: string) =>
    l.listed || !canEdit ? (l[k] ? <Money v={l[k]} /> : <span className="text-ink-subtle">—</span>) : <AmountInput label={`${what}, ${l.client}`} value={l[k]} onChange={(v) => set(i, { [k]: v })} className="w-[100px]" />;
  const sum = (f: (l: PlanLine) => number) => <Money v={rows.reduce((t, { l }) => t + f(l), 0)} />, gold = "bg-gold/[0.07]";

  return (
    <div className="space-y-4">
      <Stats>
        <Stat label={`Premium ${now}`} value={<Money v={total.year} />} sub={total.lost > 0 ? <><Money v={total.lost} /> will not renew</> : "Booked and due for renewal"} />
        <Stat mark="hi" label={`AOP premium ${next}`} value={<Money v={total.premium} />} sub={total.year > 0 ? `${signed(((total.premium - total.year) / total.year) * 100)} on ${now}` : undefined} />
        <Stat mark="hi" label="Committed brokerage" value={<Money v={total.committed} />} sub={onBase === null ? `No ${now} estimate to compare with` : `${signed(onBase)} on the ${now} Latest Estimate`} />
        <Stat label="Consultation paper impact" value={<Money v={total.paper} plus />} sub={<>On normal brokerage of <Money v={total.normal} /></>} />
        <Stat label="Pipeline, not counted" value={<Money v={total.pipeline} />} sub={`New business below ${AOP_CONV_THRESHOLD}% conversion`} />
      </Stats>

      <Card>
        <CardHeader
          title={`${verticalName} client plan`} tag={{ label: many(lines.length, "line") }}
          right={canEdit ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <input ref={file} type="file" accept=".xlsx" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); }} />
              <button type="button" onClick={download} disabled={!!busy} className={QUIET}>Download Excel</button>
              <button type="button" onClick={() => file.current?.click()} disabled={!!busy} className={QUIET}>{busy === "file" ? "Working…" : "Upload Excel"}</button>
              <button type="button" onClick={() => { setAdding((v) => !v); setMsg(null); }} aria-expanded={adding} className={QUIET}>{adding ? "Close" : "Add client"}</button>
              <button type="button" onClick={save} disabled={!!busy || (lines === saved && !(firstDraft && lines.length > 0))} className="rounded-lg bg-navy px-4 py-1.5 text-[12.5px] font-semibold text-white hover:bg-navy-800 disabled:opacity-60">{busy === "save" ? "Saving…" : "Save plan"}</button>
            </div>
          ) : (
            <div className="flex items-center gap-2">{lines.length > 0 && <button type="button" onClick={download} disabled={!!busy} className={QUIET}>Download Excel</button>}<span className="pill pill-plain">View only</span></div>
          )}
        />

        {msg && (
          <div role="status" className={cn("border-b px-5 py-2.5 text-[13px] font-semibold", msg.ok ? "border-edgreen/20 bg-edgreen-50 text-edgreen" : "border-edred/20 bg-edred-50 text-edred")}>
            {msg.text}{msg.list && <ul className="mt-1 list-disc pl-5 font-normal">{msg.list.map((x) => <li key={x}>{x}</li>)}</ul>}
          </div>
        )}
        {canEdit && firstDraft && lines.length > 0 && !msg && (
          <p className="border-b border-[var(--border-2)] px-5 py-2.5 text-[13px] text-ink-muted">This is a first draft: every client due for renewal, at {now} premium plus {CARRY_GROWTH}%. Change what you expect to be different and save it.</p>
        )}

        {adding && (
          <form onSubmit={addClient} className="flex flex-wrap items-end gap-3 border-b border-[var(--border-2)] bg-navy/[0.03] px-5 py-3">
            <Field label="Client name" className="min-w-[220px] flex-1">
              <input autoFocus list="fm-known-clients" maxLength={200} value={draft.client} onChange={(e) => setDraft({ ...draft, client: e.target.value })} className={cn(BOX, "w-full")} />
              <datalist id="fm-known-clients">{[...new Set([...left, ...lines].filter((l) => l.client_id).map((l) => l.client))].map((c) => <option key={c} value={c} />)}</datalist>
            </Field>
            <Field label="Product"><select value={draft.product} onChange={(e) => setDraft({ ...draft, product: e.target.value })} className={BOX}>{products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <Field label={`AOP premium ${next}`}><AmountInput label={`AOP premium ${next}`} value={draft.premium} onChange={(premium) => setDraft({ ...draft, premium })} /></Field>
            <button className="rounded-lg bg-navy px-4 py-2 text-[12.5px] font-semibold text-white">Add to plan</button>
          </form>
        )}

        {canEdit && left.length > 0 && (
          <details className="border-b border-[var(--border-2)] px-5 py-2.5 text-[13px]">
            <summary className="cursor-pointer font-semibold text-navy">{many(left.length, "client line")} from {last} and {now} {left.length === 1 ? "is" : "are"} not in this plan</summary>
            <div className="mt-2 flex max-h-[220px] flex-wrap gap-1.5 overflow-y-auto">
              {left.map((l) => (
                <button key={lineKey(l)} type="button" onClick={() => edit((ls) => [l, ...ls])} className="rounded-full border border-[var(--border)] px-2.5 py-1 text-[12.5px] text-ink-muted hover:border-navy hover:text-navy">
                  Add {l.client}, {l.product}, <Money v={yearPremium(l) || l.last_year_premium} />
                </button>
              ))}
            </div>
          </details>
        )}

        {lines.length > 0 && (
          <details className="border-b border-[var(--border-2)] px-5 py-2.5 text-[13px]">
            <summary className="cursor-pointer font-semibold text-navy">Consultation Paper Impact by product</summary>
            <p className="mt-2 max-w-[110ch] text-ink-muted">Taken from the IRDAI consultation paper of 23 September 2026 (Box 4A, distribution entities). It is a proposal and not yet in force. Where the brokerage rate is above the cap, the percentage brings it down to the cap.{canEdit && " Enter another percentage to change it for all lines of a product."}</p>
            {canEdit && lines.some((l) => !followsPaper(l)) && <button type="button" onClick={() => followPaper()} className={cn(QUIET, "mt-2")}>Use the paper for every line</button>}
            <ul className="mt-2 space-y-0.5 text-ink-subtle">{byProduct.filter(([, p]) => PAPER_CAPS[p.code]?.note).map(([id, p]) => <li key={id}><b>{p.code}:</b> {PAPER_CAPS[p.code].note}.</li>)}</ul>
            <div className="mt-2 overflow-x-auto">
              <table className="fm-table">
                <thead><tr><th>Product</th><th className="r">Broker cap in the paper</th><th className="r">Lines</th><th className="r">Normal Brokerage</th><th className="r">Consultation Paper %</th><th className="r">Impact</th><th className="r">Brokerage after Impact</th></tr></thead>
                <tbody>
                  {byProduct.map(([id, p]) => (
                    <tr key={id}>
                      <td className="font-semibold">{p.code}</td>
                      <td className="r" title={PAPER_CAPS[p.code]?.note}>{capText(p.code)}</td>
                      <td className="r text-ink-muted">{p.lines}</td>
                      <td className="r"><Money v={p.before} /></td>
                      <td className="r">
                        <PercentInput label={`Consultation Paper % for ${p.code}`} value={p.pct} min={-100} disabled={!canEdit} onChange={(v) => edit((ls) => ls.map((l) => (l.product_line_id === id ? { ...l, irdai_pct: v } : l)))} />
                        <div className="mt-0.5 text-[12px] text-ink-subtle">{p.auto ? "From the paper" : canEdit ? <button type="button" onClick={() => followPaper(id)} className="font-semibold text-navy hover:underline">Use the paper</button> : "Entered"}</div>
                      </td>
                      <td className="r">{p.impact ? <Money v={p.impact} plus /> : "—"}</td>
                      <td className="r font-semibold"><Money v={p.before + p.impact} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        )}

        {lines.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-[var(--border-2)] px-5 py-2.5 text-[12.5px] text-ink-muted">
            <input type="search" aria-label="Find a client" placeholder="Find a client" value={find} onChange={(e) => setFind(e.target.value)} className={cn(BOX, "w-[190px]")} />
            <select aria-label="Product" value={product} onChange={(e) => setProduct(e.target.value)} className={BOX}>
              <option value="">All products</option>
              {products.filter((p) => lines.some((l) => l.product_line_id === p.id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <label className="flex items-center gap-2"><input type="checkbox" checked={months} onChange={(e) => setMonths(e.target.checked)} className="h-4 w-4 accent-navy" />Show {now} by month</label>
            {canEdit && growing.length > 0 && (
              <span className="flex items-center gap-2 sm:ml-auto">Growth on {filtered ? "the renewals shown" : "all renewals"}
                <PercentInput label="Growth on renewals" value={growth} min={-100} max={500} onChange={setGrowth} />%
                <button type="button" onClick={grow} className={QUIET}>Apply to {growing.length}</button>
              </span>
            )}
          </div>
        )}

        <CardBody className="overflow-x-auto p-0">
          <table className="fm-table fm-sheet">
            <thead>
              <tr>
                <th className="pin" style={{ minWidth: 200 }}>Client</th><th>Product</th><th>Type</th>
                {months && <><th className="r">{last}</th><th className="r act">{now} Apr to Nov</th>{MONTHS_LEFT.map(([k, m]) => <th key={k} className="r">{m}</th>)}</>}
                <th className="r">Premium {now}</th><th className="r hi">AOP premium {next}</th><th className="r hi">Growth</th><th className="r">Brokerage %</th><th className="r">Normal Brokerage</th><th className="r">Consultation Paper %</th><th className="r">Consultation Paper Impact</th><th className="r">Conversion %</th><th className="r hi">Committed brokerage</th>
                {canEdit && <th aria-label="Remove" />}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ l, i }) => {
                const had = yearPremium(l), counts = isCommitted(l), impact = paperImpact(l), who = `${l.client}, ${l.product}`;
                return (
                  <tr key={lineKey(l)}>
                    <td className="pin font-semibold text-ink">{l.client}{l.clients ? <span className="block text-[12px] font-normal text-ink-subtle">{many(l.clients, "client")}</span> : null}</td>
                    <td className="text-ink-muted" title={products.find((p) => p.id === l.product_line_id)?.name}>{l.product}</td>
                    <td>{canEdit ? <select aria-label={`Type, ${who}`} value={l.basis} onChange={(e) => set(i, { basis: e.target.value as PlanLine["basis"] })} className={cn(BOX, "px-1")}><option value="renewal">Renewal</option><option value="new">New</option></select> : l.basis === "new" ? "New" : "Renewal"}</td>
                    {months && <><td className="r text-ink-muted">{typed(l, i, "last_year_premium", last)}</td><td className="r">{typed(l, i, "ytd_actual", `${now} Apr to Nov`)}</td>{MONTHS_LEFT.map(([k, m]) => <td key={k} className="r">{typed(l, i, k, `${now} ${m}`)}</td>)}</>}
                    <td className="r">{had ? <Money v={had} /> : <span className="text-ink-subtle">—</span>}{!!l.lost && <span className="block font-sans text-[12px] text-ink-subtle"><Money v={l.lost} /> will not renew</span>}</td>
                    <td className={cn("r", gold)}>{canEdit ? <AmountInput label={`AOP premium ${next}, ${who}`} value={l.planned_premium} onChange={(v) => set(i, { planned_premium: v })} /> : <Money v={l.planned_premium} />}</td>
                    <td className="r text-ink-muted">{had > 0 ? signed(((l.planned_premium - had) / had) * 100) : "—"}</td>
                    <td className={cn("r", gold)}>{canEdit ? <PercentInput label={`Brokerage %, ${who}`} value={l.brokerage_pct} onChange={(v) => set(i, { brokerage_pct: v })} /> : `${l.brokerage_pct}%`}</td>
                    <td className={cn("r", counts ? "text-ink" : "text-ink-subtle")} title="AOP premium at the normal brokerage rate, before the consultation paper"><Money v={brokerageBefore(l)} /></td>
                    <td className={cn("r", gold)}>
                      {canEdit ? <PercentInput label={`Consultation Paper %, ${who}`} value={l.irdai_pct} min={-100} onChange={(v) => set(i, { irdai_pct: v })} /> : `${l.irdai_pct}%`}
                      {!!l.irdai_pct && <span className="block font-sans text-[12px] text-ink-subtle">{((l.brokerage_pct * (100 + l.irdai_pct)) / 100).toFixed(2)}% after</span>}
                    </td>
                    <td className={cn("r", counts ? "text-ink-muted" : "text-ink-subtle")}>{impact ? <Money v={impact} plus /> : "—"}</td>
                    <td className={cn("r", gold)}>{l.basis === "renewal" ? <span className="text-ink-subtle">—</span> : canEdit ? <PercentInput label={`Conversion %, ${who}`} value={l.conversion_pct} onChange={(v) => set(i, { conversion_pct: v })} /> : `${l.conversion_pct}%`}</td>
                    <td className={cn("r", counts ? "font-semibold text-ink" : "text-ink-subtle")}><Money v={lineBrokerage(l)} />{!counts && <span className="block font-sans text-[12px]">Pipeline</span>}</td>
                    {canEdit && <td><button type="button" onClick={() => remove(i)} aria-label={`Remove ${who}`} title="Remove" className="rounded p-1 text-ink-subtle hover:text-edred"><X size={15} /></button></td>}
                  </tr>
                );
              })}
              {rows.length === 0 && <tr><td colSpan={19} className="py-8 text-center text-[13px] text-ink-muted">{lines.length ? "No client matches." : canEdit ? "The policy list has no business to carry forward for this vertical. Add a client or upload an Excel file." : "The Business Head has not saved a plan."}</td></tr>}
            </tbody>
            {rows.length > 0 && (
              <tfoot>
                <tr>
                  <td className="pin">{filtered ? `Total of ${many(rows.length, "line")} shown` : "Total"}</td><td /><td />
                  {months && FROM_LIST.map((k) => <td key={k} className="r">{sum((l) => l[k])}</td>)}
                  <td className="r">{sum(yearPremium)}</td><td className="r">{sum((l) => l.planned_premium)}</td><td /><td /><td className="r">{sum((l) => (isCommitted(l) ? brokerageBefore(l) : 0))}</td><td /><td className="r">{sum((l) => (isCommitted(l) ? paperImpact(l) : 0))}</td><td /><td className="r">{sum((l) => (isCommitted(l) ? lineBrokerage(l) : 0))}</td>
                  {canEdit && <td />}
                </tr>
              </tfoot>
            )}
          </table>
        </CardBody>
        {lines.length > 0 && <p className="px-5 py-3 text-[12.5px] text-ink-subtle">Normal Brokerage is the AOP premium at your brokerage rate. With the Consultation Paper Impact it gives the committed brokerage. Renewals count in full and new business from {AOP_CONV_THRESHOLD}% conversion; the totals leave out what is still pipeline. {now} premium comes from the policy list: what is booked, and what falls due for renewal by March.</p>}
      </Card>
    </div>
  );
}

/** The cap as the paper gives it, with new business where it differs. */
const capText = (code: string) => {
  const c = PAPER_CAPS[code?.toUpperCase()];
  return !c ? "Not in the paper" : c.fresh === c.renewal ? `${c.renewal}%` : `${c.renewal}%, new ${c.fresh}%`;
};
const Field = ({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) => <label className={cn("block text-[12.5px] font-semibold text-ink-muted", className)}><span className="mb-1 block">{label}</span>{children}</label>;
