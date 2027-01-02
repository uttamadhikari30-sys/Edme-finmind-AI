"use client";

import { ArrowDown, ArrowUp, GripVertical, Plus, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Card, CardHeader } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import Popup from "@/components/ui/popup";
import { quiet } from "@/components/dashboard/measure";
import { FIGURES, FORMS, MOST, TITLE, TOPS, byPolicy, fitting, formsOf, nextKey, readKept, titleOf, toKeep, waysOf, type Item, type Kept, type Size, type Spec } from "@/lib/board";
import type { Grouping } from "@/lib/groups";
import { createClient } from "@/lib/supabase/client";
import { ask } from "@/lib/ui/ask";
import { cn } from "@/lib/utils";

/** What was kept since the page was read. A page that comes back from the browser's memory is older than that. */
const latest = new Map<string, unknown>();

/** The cards of a login, kept with it a moment after each change. */
export function useBoard(login: string, saved: unknown, ids: string[], start: Item[]) {
  const [kept, setKept] = useState<Kept>(() => readKept(latest.has(login) ? latest.get(login) : saved, ids)), [state, setState] = useState<"" | "saving" | "saved" | "failed">("");
  const timer = useRef<ReturnType<typeof setTimeout>>(), waiting = useRef<{ v: unknown } | null>(null);
  const send = useCallback(async () => {
    const now = waiting.current;
    clearTimeout(timer.current);
    if (!now) return;
    waiting.current = null;
    const failed = await createClient().auth.updateUser({ data: { dashboard: now.v } }).then((r) => !!r.error, () => true);
    if (failed) waiting.current ??= now; // for the next try
    setState(failed ? "failed" : waiting.current ? "saving" : "saved");
  }, []);
  const put = (next: Kept) => {
    const v = next.cards || next.first ? toKeep({ cards: next.cards ?? start, first: next.first }) : null;
    setKept(next); setState("saving"); latest.set(login, v); waiting.current = { v };
    clearTimeout(timer.current); timer.current = setTimeout(send, 600);
  };
  useEffect(() => () => void send(), [send]); // the last change is kept on the way out, too
  return { cards: kept.cards ?? start, own: !!kept.cards, first: kept.first, state, retry: () => { setState("saving"); void send(); }, set: (cards: Item[]) => put({ ...kept, cards }), setFirst: (first: boolean) => put({ ...kept, first }), reset: () => put({ cards: null, first: false }) };
}
export type Board = ReturnType<typeof useBoard>;

/** A card of the dashboard. `show` gives nothing where it has nothing to say, and `none` then says why. */
export type Known = { id: string; title: string; about: string; size: Size; show: () => React.ReactNode; none?: string };

const SPAN: Record<Size, string> = { 1: "min-[1850px]:col-span-2 xl:col-span-3", 2: "xl:col-span-3", 3: "xl:col-span-6" };
const main = "rounded-lg bg-navy px-3.5 py-1.5 text-[12.5px] font-semibold text-white hover:opacity-90 disabled:opacity-50", icon = "grid h-7 w-7 flex-none place-items-center rounded-md text-ink-subtle hover:bg-navy/[0.08] hover:text-navy disabled:opacity-30 disabled:hover:bg-transparent";

/** The cards and charts this login has chosen, in their own order. */
export default function MyView({ board, known, draw, one, groupings }: { board: Board; known: Known[]; /** A chart of one's own. */ draw: (s: Spec, edit?: () => void) => React.ReactNode; one: boolean; groupings: Grouping[] }) {
  const [arrange, setArrange] = useState(false), [adding, setAdding] = useState(false), [made, setMade] = useState<{ at: number | null; spec: Spec } | null>(null), [held, setHeld] = useState<number | null>(null), [said, setSaid] = useState("");
  const list = board.cards, full = list.length >= MOST, nameOf = (x: Item) => (x.spec ? titleOf(fitting(x.spec, one, groupings), one, groupings) : known.find((k) => k.id === x.key)?.title ?? "");
  const move = (from: number, to: number) => { if (to < 0 || to >= list.length || from === to) return; const next = [...list]; next.splice(to, 0, next.splice(from, 1)[0]); board.set(next); setSaid(`${nameOf(list[from])} is now number ${to + 1} of ${list.length}.`); };
  const change = (i: number, x: Partial<Item>) => board.set(list.map((y, j) => (j === i ? { ...y, ...x } : y))), drop = (i: number) => board.set(list.filter((_, j) => j !== i));
  const fresh = () => setMade({ at: null, spec: { figure: "rev", by: one ? "month" : "unit", form: one ? "columns" : "bars", aop: true, top: 10, title: "" } });
  const reset = async () => { if (await ask({ title: "Go back to the suggested view?", text: "Your cards and charts are removed, and My view begins again with the suggested charts.", action: "Reset" })) { board.reset(); setArrange(false); } };
  const keep = (spec: Spec) => { if (!made) return; if (made.at === null) board.set([...list, { key: nextKey(list), size: 2, spec }]); else change(made.at, { spec }); setMade(null); };

  const body = (x: Item, i: number) => {
    if (x.spec) return draw(x.spec, () => setMade({ at: i, spec: fitting(x.spec!, one, groupings) }));
    const k = known.find((y) => y.id === x.key);
    return k?.show() || <Card className="h-full"><CardHeader title={k?.title ?? ""} /><p className="px-5 py-4 text-[13.5px] text-ink-muted">{k?.none ?? "There is nothing to show for this selection."}</p></Card>;
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <p className="min-w-[240px] flex-1 text-[13.5px] text-ink-muted">{board.state === "failed" ? <span className="font-semibold text-edred">Your view could not be saved. <button type="button" onClick={board.retry} className="underline underline-offset-2">Try again</button></span>
          : arrange ? "Drag a card to its place, or move it with the arrows. Then set its width." : board.own ? `Your own cards and charts${board.state === "saving" ? ". Saving…" : board.state === "saved" ? ". Saved with your login." : ", saved with your login."}` : "A suggestion to begin with. Add, change or remove cards; the view is saved with your login."}</p>
        <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink"><input type="checkbox" checked={board.first} onChange={(e) => board.setFirst(e.target.checked)} className="h-4 w-4 accent-[var(--navy-3)]" />Open the dashboard here</label>
        {board.own && <button type="button" onClick={reset} className={quiet}>Reset</button>}
        {list.length > 0 && <button type="button" aria-pressed={arrange} onClick={() => setArrange(!arrange)} className={cn(quiet, arrange && "border-navy bg-navy/[0.08]")}>{arrange ? "Done" : "Arrange"}</button>}
        <button type="button" onClick={() => setAdding(true)} className={quiet}>Add card</button>
        <button type="button" onClick={fresh} disabled={full} title={full ? `There is room for ${MOST} cards` : undefined} className={cn(main, "flex items-center gap-1.5")}><Plus className="h-4 w-4" aria-hidden />New chart</button>
      </div>
      <p className="sr-only" aria-live="polite">{said}</p>

      {!list.length && <Card className="grid min-h-[220px] place-items-center p-6 text-center"><div><p className="font-serif text-[19px] font-semibold text-ink">Your view is empty</p><p className="mt-1.5 text-[13.5px] text-ink-muted">Make a chart of your own, or add a card of the dashboard.</p></div></Card>}
      <div className="grid gap-4 xl:grid-cols-6">
        {list.map((x, i) => !arrange ? <div key={x.key} className={cn("min-w-0", SPAN[x.size])}>{body(x, i)}</div> : (
          <div key={x.key} draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", x.key); setHeld(i); }} onDragEnter={() => { if (held !== null && held !== i) { move(held, i); setHeld(i); } }} onDragOver={(e) => e.preventDefault()} onDrop={(e) => e.preventDefault()} onDragEnd={() => setHeld(null)}
            className={cn("min-w-0 cursor-grab overflow-hidden rounded-[14px] border-2 border-dashed border-navy/40 bg-card", SPAN[x.size], held === i && "opacity-50")}>
            <div className="flex flex-wrap items-center gap-1 bg-navy/[0.06] px-2.5 py-1.5">
              <GripVertical className="h-4 w-4 flex-none text-ink-subtle" aria-hidden />
              <span className="min-w-[90px] flex-1 truncate text-[13.5px] font-semibold text-ink">{nameOf(x)}</span>
              <Choice<"1" | "2" | "3"> label={`Width of ${nameOf(x)}`} value={String(x.size) as "1" | "2" | "3"} onChange={(v) => change(i, { size: Number(v) as Size })} options={[{ id: "1", label: "Small", title: "A third of a wide screen" }, { id: "2", label: "Half" }, { id: "3", label: "Full" }]} />
              <button type="button" className={icon} disabled={!i} onClick={() => move(i, i - 1)} title="Move up" aria-label={`Move ${nameOf(x)} up`}><ArrowUp className="h-4 w-4" aria-hidden /></button>
              <button type="button" className={icon} disabled={i === list.length - 1} onClick={() => move(i, i + 1)} title="Move down" aria-label={`Move ${nameOf(x)} down`}><ArrowDown className="h-4 w-4" aria-hidden /></button>
              <button type="button" className={icon} onClick={() => drop(i)} title="Remove" aria-label={`Remove ${nameOf(x)}`}><X className="h-4 w-4" aria-hidden /></button>
            </div>
            <div className="pointer-events-none max-h-[190px] overflow-hidden opacity-70" aria-hidden {...({ inert: "" } as object)}>{body(x, i)}</div>
          </div>
        ))}
      </div>

      {adding && (
        <Popup title="Add a card" sub={full ? `There is room for ${MOST} cards. Remove one to add another.` : "Cards of the other views. They follow the period and the selection at the top."} width="max-w-3xl" onClose={() => setAdding(false)}>
          <ul className="grid sm:grid-cols-2">
            {known.map((k) => {
              const at = list.findIndex((x) => x.key === k.id);
              return (
                <li key={k.id} className="flex items-center gap-3 border-b border-[var(--border-2)] px-5 py-3 sm:odd:border-r">
                  <span className="min-w-0 flex-1"><span className="block text-[14px] font-semibold text-ink">{k.title}</span><span className="block text-[13px] leading-snug text-ink-muted">{k.about}</span></span>
                  {at >= 0 ? <button type="button" onClick={() => drop(at)} className={quiet}>Remove</button> : <button type="button" disabled={full} onClick={() => board.set([...list, { key: k.id, size: k.size }])} className={main}>Add</button>}
                </li>
              );
            })}
          </ul>
        </Popup>
      )}
      {made && <Maker start={made.spec} change={made.at !== null} {...{ draw, one, groupings, keep }} close={() => setMade(null)} />}
    </div>
  );
}

/** A chart is chosen on the left and drawn with the company's own figures on the right. */
function Maker({ start, change, draw, one, groupings, keep, close }: { start: Spec; change: boolean; draw: (s: Spec) => React.ReactNode; one: boolean; groupings: Grouping[]; keep: (s: Spec) => void; close: () => void }) {
  const [spec, put] = useState(() => fitting(start, one, groupings)), set = (p: Partial<Spec>) => put((s) => fitting({ ...s, ...p }, one, groupings)), month = spec.by === "month";
  const row = (label: string, control: React.ReactNode) => <div><p className="mb-1.5 text-[13px] font-semibold text-ink">{label}</p>{control}</div>;
  return (
    <Popup title={change ? "Change the chart" : "New chart"} sub="It follows the period and the selection at the top of the dashboard." width="max-w-6xl" onClose={close}>
      <div className="grid lg:grid-cols-[minmax(0,400px)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4 border-b border-[var(--border-2)] px-5 py-4 lg:border-b-0 lg:border-r">
          {row("Figure", <Choice label="Figure" value={spec.figure} onChange={(v) => set({ figure: v })} options={FIGURES} />)}
          {row("Divided by", <Choice label="Divided by" value={spec.by} onChange={(v) => set({ by: v })} options={waysOf(spec.figure, one, groupings)} />)}
          {row("Shown as", <Choice label="Shown as" value={spec.form} onChange={(v) => set({ form: v })} options={formsOf(spec.figure, spec.by).map((f) => ({ id: f, label: FORMS[f] }))} />)}
          {!month && spec.form !== "share" && row("Lines", <Choice label="Lines" value={String(spec.top)} onChange={(v) => set({ top: Number(v) })} options={TOPS.map((n) => ({ id: String(n), label: n ? `Largest ${n}` : "All" }))} />)}
          {!byPolicy(spec.by) && spec.form !== "share" && <label className="flex cursor-pointer items-center gap-2 text-[13.5px] text-ink"><input type="checkbox" checked={spec.aop} onChange={(e) => set({ aop: e.target.checked })} className="h-4 w-4 accent-[var(--navy-3)]" />Compare with the AOP</label>}
          <label className="block"><span className="mb-1.5 block text-[13px] font-semibold text-ink">Title</span><input value={spec.title} maxLength={TITLE} onChange={(e) => put({ ...spec, title: e.target.value })} placeholder={titleOf({ ...spec, title: "" }, one, groupings)} className="w-full rounded-lg border border-[var(--border)] bg-card px-3 py-2 text-[14px] text-ink outline-none focus:border-navy" /></label>
        </div>
        <div className="min-h-[380px] bg-[var(--bg)] p-4 sm:p-5">{draw(spec)}</div>
      </div>
      <div className="flex justify-end gap-2 border-t border-[var(--border-2)] px-5 py-3"><button type="button" onClick={close} className={quiet}>Cancel</button><button type="button" onClick={() => keep(spec)} className={main}>{change ? "Save changes" : "Add to My view"}</button></div>
    </Popup>
  );
}
