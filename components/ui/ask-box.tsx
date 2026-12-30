"use client";

import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/utils";
import { openQuestion, watchQuestion } from "@/lib/ui/ask";

/** Shows the question that lib/ui/ask.ts holds. One in the app's frame serves every page. */
export default function AskBox() {
  const q = useSyncExternalStore(watchQuestion, openQuestion, () => null);
  const box = useRef<HTMLDialogElement>(null), id = useId(), [note, setNote] = useState("");
  useEffect(() => { setNote(""); if (q && !box.current?.open) box.current?.showModal(); }, [q?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!q) return null;
  const wait = !!q.note?.required && !note.trim();
  return (
    <dialog ref={box} aria-labelledby={`${id}t`} aria-describedby={q.text ? `${id}d` : undefined} onCancel={(e) => { e.preventDefault(); q.done(null); }} onClick={(e) => e.target === box.current && q.done(null)}
      className="m-auto w-[min(460px,calc(100vw-32px))] rounded-2xl border border-[var(--border)] bg-card p-0 text-ink shadow-card backdrop:bg-black/50 backdrop:backdrop-blur-[2px]">
      <form className="p-5 sm:p-6" onSubmit={(e) => { e.preventDefault(); if (!wait) q.done({ note: note.trim() }); }}>
        <h2 id={`${id}t`} className="font-serif text-[18px] font-bold leading-snug text-navy">{q.title}</h2>
        {q.text && <p id={`${id}d`} className="mt-2 whitespace-pre-line text-[13.5px] leading-relaxed text-ink-muted">{q.text}</p>}
        {q.note && (
          <label className="mt-4 block text-[12.5px] font-semibold text-ink">{q.note.label}
            <textarea autoFocus rows={3} maxLength={600} value={note} onChange={(e) => setNote(e.target.value)} className="mt-1.5 w-full rounded-lg border border-[var(--border)] bg-card-alt px-3 py-2 text-[13px] font-normal text-ink outline-none focus:border-navy" />
          </label>
        )}
        <div className="mt-5 flex justify-end gap-2">
          {!q.plain && <button type="button" autoFocus={!!q.danger && !q.note} onClick={() => q.done(null)} className="rounded-lg border border-[var(--border)] bg-card px-4 py-2 text-[13px] font-semibold text-ink-muted hover:text-navy">Cancel</button>}
          <button type="submit" autoFocus={!q.danger && !q.note} disabled={wait} className={cn("rounded-lg px-4 py-2 text-[13px] font-semibold text-white hover:brightness-110 disabled:opacity-50", q.danger ? "bg-edred" : "bg-navy")}>{q.plain ? "Close" : q.action ?? "Continue"}</button>
        </div>
      </form>
    </dialog>
  );
}
