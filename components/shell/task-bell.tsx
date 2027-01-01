"use client";

import Link from "next/link";
import { Bell, CircleCheck } from "lucide-react";
import { tool, useDrop } from "@/lib/ui/drop";
import { cn } from "@/lib/utils";
import type { Task } from "@/lib/tasks";

/** Everything waiting for this person, on every page. */
export default function TaskBell({ tasks }: { tasks: Task[] }) {
  const { open, setOpen, box } = useDrop();
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label={tasks.length ? `Pending actions: ${tasks.length}` : "No pending actions"}
        className={cn(tool, "relative w-9 justify-center px-0")}
      >
        <Bell className="h-[18px] w-[18px]" aria-hidden />
        {tasks.length > 0 && (
          <span className={cn("absolute right-0 top-0 min-w-[18px] rounded-full px-1 text-center text-[12px] font-bold leading-[18px] text-white", tasks.some((t) => t.urgent) ? "bg-edred" : "bg-navy")}>{tasks.length}</span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-full z-[96] mt-2 w-[min(360px,calc(100vw-24px))] max-sm:fixed max-sm:left-3 max-sm:right-3 max-sm:top-[64px] max-sm:w-auto rounded-xl border border-[var(--border)] bg-card p-2 shadow-card">
          <div className="px-2.5 pb-1.5 pt-1 text-[13px] font-semibold text-ink">Pending actions</div>
          {tasks.length === 0 ? (
            <div className="flex items-center gap-2.5 px-2.5 py-4 text-[13px] text-ink-muted">
              <CircleCheck className="h-5 w-5 text-edgreen" aria-hidden /> There are no pending actions.
            </div>
          ) : (
            tasks.map((t) => (
              <Link key={t.id} href={t.href} onClick={() => setOpen(false)} className="flex items-start gap-2.5 rounded-lg px-2.5 py-2 hover:bg-bg-alt">
                <span className={cn("mt-[7px] h-2 w-2 flex-shrink-0 rounded-full", t.urgent ? "bg-edred" : "bg-gold")} aria-hidden />
                <span>
                  <span className="block text-[13px] font-semibold text-ink">{t.title}</span>
                  {t.detail && <span className={cn("block text-[12.5px]", t.urgent ? "text-edred" : "text-ink-subtle")}>{t.detail}</span>}
                </span>
              </Link>
            ))
          )}
        </div>
      )}
    </div>
  );
}
