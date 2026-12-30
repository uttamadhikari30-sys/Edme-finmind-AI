"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Money from "@/components/ui/money";
import type { Decision } from "@/lib/dashboard-decisions";
import { cn } from "@/lib/utils";

/** Three decisions, with the rest one click away. */
export default function Decisions({ list, sample, show }: { list: Decision[]; /** The policy list is still the sample one. */ sample: boolean; show: (unit: string) => void }) {
  const [all, setAll] = useState(false);
  const act = "inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 py-1.5 text-[13px] font-semibold text-navy hover:border-navy";
  return (
    <Card>
      <CardHeader title="Decisions today" right={sample ? <span className="text-[12.5px] text-ink-subtle">Sample policies</span> : undefined} />
      {!list.length ? <CardBody className="text-[13.5px] text-ink-muted">No decision is pending.</CardBody> : (
        <ol className="grid divide-y divide-[var(--border-2)] lg:grid-cols-3 lg:divide-y-0">
          {(all ? list : list.slice(0, 3)).map((d, i) => (
            <li key={d.id} className={cn("flex flex-col px-5 py-4", i % 3 > 0 && "lg:border-l lg:border-[var(--border-2)]", i > 2 && "lg:border-t lg:border-[var(--border-2)]")}>
              <h3 className="text-[15px] font-semibold leading-snug text-ink">{d.title}</h3>
              {!!d.amount && <p className="mt-1.5 text-[13px] text-ink-muted"><span className="mr-1.5 font-mono text-[22px] font-semibold text-ink"><Money v={d.amount} /></span>{d.what}</p>}
              {d.detail && <p className={cn("mt-1.5 text-[13px] leading-relaxed", d.urgent ? "font-semibold text-edred" : "text-ink-muted")}>{d.detail}</p>}
              <div className="mt-auto pt-3.5">
                <p className="mb-2.5 text-[13px] text-ink-muted empty:hidden">{d.owner && <>Owner: <b className="font-semibold text-ink">{d.owner}</b></>}</p>
                {d.unit ? <button type="button" onClick={() => show(d.unit!)} className={act}>{d.button}</button>
                  : <Link href={d.href ?? "#"} className={act}>{d.button}<ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link>}
              </div>
            </li>
          ))}
        </ol>
      )}
      {list.length > 3 && <button type="button" onClick={() => setAll(!all)} aria-expanded={all} className="w-full border-t border-[var(--border-2)] py-2.5 text-[13px] font-semibold text-navy hover:bg-navy/[0.05]">{all ? "Show the first three" : `Show ${list.length - 3} more`}</button>}
    </Card>
  );
}
