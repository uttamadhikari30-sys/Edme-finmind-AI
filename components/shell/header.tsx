"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { ChevronRight, Menu, Search, Star } from "lucide-react";
import PageTabs, { fitOf } from "@/components/shell/page-tabs";
import ThemeSwitcher, { AmountsSwitcher } from "@/components/shell/theme-switcher";
import SignOutButton from "@/components/shell/sign-out";
import TaskBell from "@/components/shell/task-bell";
import { useOrg } from "@/components/shell/org-context";
import { HOME, locate, navFor } from "@/lib/nav";
import { togglePin, useMyPages, visited } from "@/lib/ui/my-pages";
import { tool } from "@/lib/ui/drop";
import type { Task } from "@/lib/tasks";
import { cn } from "@/lib/utils";

/** The top bar. In its middle are the tabs of the page, or its name; the dashboard puts its lists there. */
export default function Header({ tasks }: { tasks: Task[] }) {
  const org = useOrg(), pathname = usePathname(), hit = locate(navFor(org.role, org), pathname);
  const home = pathname === HOME.href, page = hit?.page ?? (home ? HOME : null), pinned = useMyPages().pins.includes(page?.href ?? ""), fit = hit && fitOf(hit.item.pages);

  useEffect(() => {
    document.title = page ? `${page.label} · FINMIND AI` : "FINMIND AI";
    if (page && page.href !== HOME.href) visited(page.href);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page?.href]);

  return (
    <header className="fixed left-0 right-0 top-0 z-[90] flex h-[60px] items-center gap-1 border-b border-[var(--border)] bg-card px-2 sm:px-5 lg:left-[104px] print:hidden">
      <button type="button" aria-label="Open the menu" onClick={() => window.dispatchEvent(new Event("fm:menu"))} className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-lg text-ink-muted hover:text-navy lg:hidden">
        <Menu className="h-5 w-5" aria-hidden />
      </button>
      <Link href={HOME.href} className="mr-4 hidden flex-shrink-0 items-center gap-3.5 lg:flex">
        <Image src="/edme-logo.png" alt="Edme Insurance Brokers" width={167} height={40} priority style={{ height: "40px", width: "auto" }} />
        <span className="hidden border-l border-[var(--border)] py-1.5 pl-3.5 text-[14px] font-bold text-ink xl:block">FINMIND AI</span>
      </Link>

      <div id="bar" className="hidden min-w-0 items-center gap-2 2xl:flex" />
      {fit && <PageTabs at="bar" />}
      <nav aria-label="You are here" className={cn("flex min-w-0 items-center gap-1.5 text-[14px]", home ? "2xl:hidden" : fit?.[1])}>
        {hit && <span className="hidden items-center gap-1.5 whitespace-nowrap text-ink-subtle md:flex lg:hidden">{hit.section.label}<ChevronRight className="h-3.5 w-3.5" aria-hidden /></span>}
        <span className="truncate font-semibold text-ink">{page?.label ?? "FINMIND AI"}</span>
      </nav>
      {hit && (
        <button type="button" onClick={() => togglePin(hit.page.href)} aria-pressed={pinned} title={pinned ? "Remove from pinned pages" : "Add to pinned pages"} aria-label={pinned ? `Unpin ${hit.page.label}` : `Pin ${hit.page.label}`} className="grid h-8 w-8 flex-shrink-0 place-items-center rounded-md text-ink-subtle hover:text-gold">
          <Star className={cn("h-4 w-4", pinned && "fill-gold text-gold")} aria-hidden />
        </button>
      )}

      <div className="ml-auto flex flex-shrink-0 items-center gap-0.5 sm:gap-1">
        <button type="button" onClick={() => window.dispatchEvent(new Event("fm:command-open"))} title="Ctrl K" aria-label="Search pages, verticals and actions" className={tool}>
          <Search className="h-4 w-4" aria-hidden /><span className="hidden xl:inline">Search or ask</span>
        </button>
        <ThemeSwitcher />
        <AmountsSwitcher />
        <TaskBell tasks={tasks} />
        <SignOutButton />
      </div>
    </header>
  );
}
