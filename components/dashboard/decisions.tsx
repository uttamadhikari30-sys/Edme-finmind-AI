"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import type { Decision } from "@/lib/dashboard-decisions";
import { cn } from "@/lib/utils";

/** Three decisions, each a line that leads to where it is made, with the rest one click away. */
export default function Decisions({ list, sample, show }: { list: Decision[]; /** The policy list is still the sample one. */ sample: boolean; show: (unit: string) => void }) {
  const [all, setAll] = useState(false), row = "group flex w-full items-center gap-3 px-5 py-2.5 text-left hover:bg-navy/[0.05] focus-visible:![outline-offset:-3px]";
  return (
    <Card className="flex h-full flex-col">
      <CardHeader title="Decisions today" right={<span className="text-[12.5px] text-ink-subtle">{sample ? "Sample policies" : list.length || ""}</span>} />
      {!list.length ? <p className="px-5 py-4 text-[13.5px] text-ink-muted">No decision is pending.</p> : (
        <ol className="flex flex-1 flex-col divide-y divide-[var(--border-2)]">
          {(all ? list : list.slice(0, 3)).map((d) => {
            const body = (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] font-semibold leading-snug text-ink">{d.title}</span>
                  <span className="mt-0.5 flex items-start justify-between gap-3">
                    <span className="min-w-0 text-[13px] leading-snug text-ink-muted">{d.detail && <span className={cn(d.urgent && "font-medium text-edred")}>{d.detail.replace(/[^.]$/, "$&.")} </span>}{d.owner && <span className="text-ink-subtle">Owner: {d.owner}</span>}</span>
                    {!!d.amount && <span className="max-w-[120px] flex-shrink-0 text-right leading-snug"><span className="block font-mono text-[15px] font-semibold text-ink"><Money v={d.amount} /></span><span className="block text-[12.5px] text-ink-subtle">{d.what}</span></span>}
                  </span>
                </span>
                <ChevronRight className="h-4 w-4 flex-shrink-0 text-ink-subtle group-hover:text-navy" aria-hidden />
              </>
            );
            return <li key={d.id} className="flex flex-1">{d.unit ? <button type="button" title={d.clients ?? d.button} onClick={() => show(d.unit!)} className={row}>{body}</button> : <Link href={d.href ?? "#"} title={d.clients ?? d.button} className={row}>{body}</Link>}</li>;
          })}
        </ol>
      )}
      {list.length > 3 && <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="w-full border-t border-[var(--border-2)] py-2 text-[13px] font-semibold text-navy hover:bg-navy/[0.05]">{all ? "Show the first three" : `Show ${list.length - 3} more`}</button>}
    </Card>
  );
}
