"use client";

import { ChevronRight } from "lucide-react";
import Money from "@/components/ui/money";
import type { Idea } from "@/lib/ideas";

/** What the figures themselves advise, each step with its worth and the way to where it is done. */
export default function Advice({ ideas, act }: { ideas: Idea[]; act: (i: Idea) => void }) {
  if (!ideas.length) return <p className="px-5 py-4 text-[13.5px] text-ink-muted">There is nothing to advise on yet. Advice appears once revenue and cost are posted.</p>;
  return (
    <ol className="grid overflow-hidden md:grid-cols-2 xl:grid-cols-3">
      {ideas.map((i) => {
        const open = !!(i.unit || i.href), body = (
          <>
            <span className="flex w-full items-start justify-between gap-3"><span className="text-[15px] font-semibold leading-snug text-ink">{i.title}</span>{open && <ChevronRight className="mt-0.5 h-4 w-4 flex-shrink-0 text-ink-subtle group-hover:text-navy" aria-hidden />}</span>
            <span className="mt-1 text-[13px] leading-snug text-ink-muted">{i.why}</span>
            <span className="mt-auto flex w-full flex-wrap items-baseline gap-x-2 gap-y-0.5 pt-3">{!!i.amount && <><span className="font-mono text-[19px] font-semibold text-edgreen"><Money v={i.amount} /></span><span className="text-[13px] text-ink-muted">{i.what}</span></>}<span className="ml-auto text-[13px] text-ink-subtle">{i.kind}</span></span>
          </>
        ), cell = "group flex h-full w-full flex-col px-5 py-4 text-left";
        return <li key={i.id} className="bg-card shadow-[0_0_0_1px_var(--border-2)]">{open ? <button type="button" onClick={() => act(i)} className={`${cell} hover:bg-navy/[0.04] focus-visible:![outline-offset:-3px]`}>{body}</button> : <div className={cell}>{body}</div>}</li>;
      })}
    </ol>
  );
}
