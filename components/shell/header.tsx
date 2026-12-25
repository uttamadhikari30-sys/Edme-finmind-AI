"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { ChevronRight, Menu, Search, Sparkles, Star } from "lucide-react";
import ThemeSwitcher from "@/components/shell/theme-switcher";
import TaskBell from "@/components/shell/task-bell";
import { useOrg } from "@/components/shell/org-context";
import { HOME, locate, navFor } from "@/lib/nav";
import { togglePin, useMyPages, visited } from "@/lib/ui/my-pages";
import type { Task } from "@/lib/tasks";
import { cn } from "@/lib/utils";

export default function Header({ tasks }: { tasks: Task[] }) {
  const { role, isMd } = useOrg();
  const pathname = usePathname();
  const hit = locate(navFor(role, isMd), pathname);
  const page = hit?.page ?? (pathname === HOME.href ? HOME : null);
  const pinned = useMyPages().pins.includes(page?.href ?? "");

  useEffect(() => {
    document.title = page ? `${page.label} · FINMIND AI` : "FINMIND AI";
    if (page && page.href !== HOME.href) visited(page.href);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page?.href]);

  return (
    <header className="fixed left-0 right-0 top-0 z-[90] flex h-[58px] items-center gap-2 border-b border-[var(--glass-brd)] bg-card/75 px-3 backdrop-blur-xl backdrop-saturate-150 sm:px-5 lg:left-[256px] print:hidden">
      <button type="button" aria-label="Open the menu" onClick={() => window.dispatchEvent(new Event("fm:menu"))} className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-lg text-ink-muted hover:text-navy lg:hidden">
        <Menu className="h-5 w-5" aria-hidden />
      </button>
      <nav aria-label="You are here" className="flex min-w-0 flex-1 items-center gap-1.5 text-[13px]">
        {hit && (
          <span className="hidden items-center gap-1.5 whitespace-nowrap text-ink-subtle md:flex">
            {hit.section.label}
            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          </span>
        )}
        {hit && hit.item.pages.length > 1 && (
          <span className="hidden items-center gap-1.5 whitespace-nowrap text-ink-subtle xl:flex">
            {hit.item.label}
            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          </span>
        )}
        <span className="truncate font-bold text-navy">{page?.label ?? "FINMIND AI"}</span>
        {hit && (
          <button type="button" onClick={() => togglePin(hit.page.href)} aria-pressed={pinned} title={pinned ? "Remove from the top of the menu" : "Keep at the top of the menu"} aria-label={pinned ? `Unpin ${hit.page.label}` : `Pin ${hit.page.label}`} className="grid h-7 w-7 flex-shrink-0 place-items-center rounded-md text-ink-subtle hover:text-gold">
            <Star className={cn("h-[15px] w-[15px]", pinned && "fill-gold text-gold")} aria-hidden />
          </button>
        )}
      </nav>
      <button
        type="button"
        onClick={() => window.dispatchEvent(new Event("fm:command-open"))}
        aria-label="Search pages, verticals and actions"
        className="flex h-9 items-center gap-2 rounded-lg border border-[var(--border)] bg-bg-alt px-2.5 text-[12.5px] font-medium text-ink-subtle hover:border-navy hover:text-navy"
      >
        <Search className="h-4 w-4" aria-hidden />
        <span className="hidden lg:inline">Search or ask</span>
        <kbd className="hidden rounded border border-[var(--border)] bg-card px-1.5 py-0.5 text-[11px] font-semibold lg:inline">Ctrl K</kbd>
      </button>
      <button type="button" onClick={() => window.dispatchEvent(new Event("fm:aria"))} title="Ask Aria, your finance analyst" className="flex h-9 items-center gap-1.5 rounded-lg bg-navy px-3 text-[12.5px] font-semibold text-white hover:brightness-110">
        <Sparkles className="h-4 w-4" aria-hidden />
        <span>Aria</span>
      </button>
      <ThemeSwitcher money />
      <TaskBell tasks={tasks} />
    </header>
  );
}
