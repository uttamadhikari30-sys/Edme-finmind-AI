"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { okToLeave, useAnyUnsaved } from "@/lib/ui/unsaved";

/** Asks before a link or a closed tab throws away unsaved work, on every page. */
export default function UnsavedGuard() {
  const dirty = useAnyUnsaved(), router = useRouter();
  useEffect(() => {
    if (!dirty) return;
    const close = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    const click = (e: MouseEvent) => {
      const a = (e.target as Element)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download") || e.ctrlKey || e.metaKey || e.shiftKey || a.getAttribute("href")!.startsWith("#")) return;
      e.preventDefault(); e.stopPropagation();
      const to = new URL(a.href);
      okToLeave().then((ok) => { if (ok) to.origin === location.origin ? router.push(to.pathname + to.search + to.hash) : location.assign(a.href); });
    };
    window.addEventListener("beforeunload", close);
    document.addEventListener("click", click, true);
    return () => { window.removeEventListener("beforeunload", close); document.removeEventListener("click", click, true); };
  }, [dirty, router]);
  return null;
}
