"use client";

import { useEffect, useRef, useState } from "react";

/** A panel under a button. A click elsewhere closes it, and so does Escape, which goes back to the button. */
export function useDrop() {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(false); box.current?.querySelector("button")?.focus(); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  return { open, setOpen, box };
}

/** A control in the top bar: plain text with its icon. */
export const tool = "flex h-9 flex-shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-2.5 text-[13.5px] font-medium text-ink-muted hover:bg-navy/[0.07] hover:text-navy aria-expanded:bg-navy/[0.07] aria-expanded:text-navy";
/** A control that holds a choice: a list, a period, an export. */
export const picker = "flex h-9 items-center gap-2 whitespace-nowrap rounded-lg border border-[var(--border)] bg-card px-3 text-[13.5px] font-medium text-ink hover:border-navy disabled:cursor-not-allowed disabled:opacity-60";
