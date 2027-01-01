"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import type { Decision } from "@/lib/dashboard-decisions";
import { cn } from "@/lib/utils";

/** Three decisions beside each other, each one a way to where it is made, with the rest one click away. */
export default function Decisions({ list, sample, show }: { list: Decision[]; /** The policy list is still the sample one. */ sample: boolean; show: (unit: string) => void }) {
  const [all, setAll] = useState(false), cell = "group flex w-full flex-col px-5 py-4 text-left hover:bg-navy/[0.04] focus-visible:![outline-offset:-3px]";
  return (
    <Card>
      <CardHeader title="Decisions today" right={<>{sample && <span className="text-[12.5px] text-ink-subtle">Sample policies</span>}{list.length > 3 && <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="text-[13px] font-semibold text-navy hover:underline">{all ? "Show the first three" : `Show all ${list.length}`}</button>}</>} />
      {!list.length ? <p className="px-5 py-4 text-[13.5px] text-ink-muted">No decision is pending.</p> : (
        <ol className={cn("grid", list.length > 1 && (list.length === 2 ? "lg:grid-cols-2" : "lg:grid-cols-3"))}>
          {(all ? list : list.slice(0, 3)).map((d, i) => {
            const body = (
              <>
                <span className="flex w-full items-start justify-between gap-3"><span className="text-[15px] font-semibold leading-snug text-ink">{d.title}</span><ChevronRight className="mt-0.5 h-4 w-4 flex-shrink-0 text-ink-subtle group-hover:text-navy" aria-hidden /></span>
                {d.detail && <span className={cn("mt-1 text-[13px] leading-snug", d.urgent ? "font-medium text-edred" : "text-ink-muted")}>{d.detail.replace(/[^.]$/, "$&.")}</span>}
                <span className="mt-auto flex w-full flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 pt-3">
                  {!!d.amount && <span className="whitespace-nowrap"><span className="font-mono text-[19px] font-semibold text-navy"><Money v={d.amount} /></span> <span className="text-[13px] text-ink-muted">{d.what}</span></span>}
                  {d.owner && <span className="text-[13px] text-ink-subtle">Owner: {d.owner}</span>}
                </span>
              </>
            );
            return <li key={d.id} className={cn("flex border-[var(--border-2)]", i > 0 && "border-t", i < 3 && "lg:border-t-0", i % 3 > 0 && "lg:border-l")}>{d.unit ? <button type="button" title={d.clients ?? d.button} onClick={() => show(d.unit!)} className={cell}>{body}</button> : <Link href={d.href ?? "#"} title={d.clients ?? d.button} className={cell}>{body}</Link>}</li>;
          })}
        </ol>
      )}
    </Card>
  );
}
