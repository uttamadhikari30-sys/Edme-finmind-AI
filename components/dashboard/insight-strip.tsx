"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";

export type Insight = { tone: "good" | "warn" | "info"; icon: string; text: string; href?: string };

const TONE: Record<Insight["tone"], string> = {
  good: "border-edgreen/30 bg-edgreen/[0.08] text-edgreen",
  warn: "border-edred/30 bg-edred/[0.08] text-edred",
  info: "border-navy/25 bg-navy/[0.06] text-navy",
};

/** Aria highlights — a smart "what changed & why" strip of grounded insights,
 *  each optionally drilling through to the relevant page. */
export default function InsightStrip({ items }: { items: Insight[] }) {
  if (!items.length) return null;
  return (
    <div className="fm-glass rounded-2xl px-4 py-3 mb-4 flex items-center gap-3 flex-wrap">
      <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-navy whitespace-nowrap">
        <span className="text-[14px]">✦</span> Aria highlights
      </span>
      <span className="w-px h-5 bg-[var(--border)] hidden sm:block" />
      <div className="flex items-center gap-2 flex-wrap">
        {items.map((it, i) => {
          const chip = (
            <span className={cn("inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-semibold transition", TONE[it.tone], it.href && "hover:brightness-110 cursor-pointer")}>
              <span className="text-[13px] leading-none">{it.icon}</span>
              <span className="text-ink-muted font-medium">{it.text}</span>
            </span>
          );
          return it.href ? <Link key={i} href={it.href}>{chip}</Link> : <span key={i}>{chip}</span>;
        })}
      </div>
    </div>
  );
}
