"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A plain pop-up over the dimmed page. Close, Escape or a click beside it closes it. */
export default function Popup({ title, tags, sub, width = "max-w-lg", onClose, children }: { title: string; tags?: ReactNode; sub?: ReactNode; width?: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    // Escape belongs to a question asked over the pop-up first.
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) onClose(); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [onClose]);
  // The keyboard goes into the pop-up, and back to where it was once it is closed.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    if (!box.current?.contains(from)) box.current?.focus({ preventScroll: true });
    return () => { if (from?.isConnected) from.focus({ preventScroll: true }); };
  }, []);
  return (
    <div className="fixed inset-0 z-[200] !m-0 flex overflow-y-auto bg-black/40 p-4 sm:p-6" onClick={onClose}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} className={cn("m-auto w-full overflow-hidden focus-visible:![outline:none] rounded-[10px] border border-[var(--border)] bg-card shadow-deep", width)}>
        <div className="flex items-start gap-4 border-b border-[var(--border-2)] px-5 py-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2"><h3 className="font-serif text-[18px] font-semibold leading-snug text-ink">{title}</h3>{tags}</div>
            {sub && <div className="mt-0.5 text-[12.5px] leading-snug text-ink-muted">{sub}</div>}
          </div>
          <button type="button" onClick={onClose} className="text-[13px] font-semibold text-navy hover:underline">Close</button>
        </div>
        {children}
      </div>
    </div>
  );
}
