"use client";

import { useEffect } from "react";
import { okToLeave, useAnyUnsaved } from "@/lib/ui/unsaved";

/** Asks before a link or a closed tab throws away unsaved work, on every page. */
export default function UnsavedGuard() {
  const dirty = useAnyUnsaved();
  useEffect(() => {
    if (!dirty) return;
    const close = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    const click = (e: MouseEvent) => {
      const a = (e.target as Element)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download") || e.ctrlKey || e.metaKey || e.shiftKey || a.getAttribute("href")!.startsWith("#")) return;
      if (!okToLeave()) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener("beforeunload", close);
    document.addEventListener("click", click, true);
    return () => { window.removeEventListener("beforeunload", close); document.removeEventListener("click", click, true); };
  }, [dirty]);
  return null;
}
