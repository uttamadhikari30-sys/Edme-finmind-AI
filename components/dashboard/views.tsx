"use client";

import { useRef } from "react";
import { cn } from "@/lib/utils";

/** The parts of the dashboard below the key figures, one at a time, so that none of them is far down the page. */
export default function Views<T extends string>({ list, value, onChange }: { list: { id: T; label: string; /** How many things are in it. */ count?: number }[]; value: T; onChange: (v: T) => void }) {
  const strip = useRef<HTMLDivElement>(null);
  const go = (i: number) => { const to = list[(i + list.length) % list.length]; onChange(to.id); strip.current?.querySelector<HTMLElement>(`[data-view="${to.id}"]`)?.focus(); };
  // From further down the page the new view is shown from its beginning.
  const begin = () => { const above = strip.current?.previousElementSibling?.getBoundingClientRect().bottom ?? 60; if (above < 60) window.scrollBy({ top: above - 52 }); };
  return (
    <div ref={strip} role="tablist" aria-label="Dashboard views" className="fm-views print:hidden">
      {list.map((v, i) => (
        <button key={v.id} type="button" role="tab" data-view={v.id} aria-selected={value === v.id} tabIndex={value === v.id ? 0 : -1} onClick={(e) => { onChange(v.id); begin(); e.currentTarget.scrollIntoView({ block: "nearest", inline: "center" }); }}
          onKeyDown={(e) => { if (e.key === "ArrowRight") go(i + 1); else if (e.key === "ArrowLeft") go(i - 1); }}
          className={cn("flex-none whitespace-nowrap border-b-[3px] px-1 pb-2 pt-1.5 text-[15px] font-semibold", value === v.id ? "border-navy text-navy" : "border-transparent text-ink-muted hover:text-navy")}>
          {v.label}{!!v.count && <span className="ml-1.5 font-mono text-[12.5px] font-medium text-ink-subtle">{v.count}</span>}
        </button>
      ))}
    </div>
  );
}
