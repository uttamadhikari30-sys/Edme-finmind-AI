"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useOrg } from "@/components/shell/org-context";
import { cn } from "@/lib/utils";
import { locate, navFor, type NavPage } from "@/lib/nav";

/** From which width of the window the tabs have room in the top bar: shown there, and gone from the page. */
const FIT: [room: number, inBar: string, inPage: string][] = [
  [530, "xl:flex", "xl:hidden"], [690, "min-[1440px]:flex", "min-[1440px]:hidden"], [790, "2xl:flex", "2xl:hidden"], [1050, "min-[1800px]:flex", "min-[1800px]:hidden"],
];
/** The classes for these tabs, or null where they stay in the page (one page, or too many names). */
export function fitOf(pages: NavPage[]): [inBar: string, inPage: string] | null {
  const need = pages.reduce((n, p) => n + p.label.length * 7.3 + 24, 0), f = pages.length > 1 && FIT.find(([room]) => need <= room);
  return f ? [f[1], f[2]] : null;
}

/** Tabs for pages that share one menu item (e.g. the reconciliations): in the top bar where there is room, else above the page. */
export default function PageTabs({ at = "page" }: { at?: "bar" | "page" }) {
  const org = useOrg(), hit = locate(navFor(org.role, org), usePathname());
  if (!hit || hit.item.pages.length < 2) return null;
  const fit = fitOf(hit.item.pages), bar = at === "bar";
  return (
    <nav aria-label={`${hit.item.label} pages`} className={cn("no-print", bar ? cn("hidden h-full min-w-0 items-stretch overflow-x-auto overflow-y-hidden", fit?.[0]) : cn("mb-4 flex items-end gap-1 overflow-x-auto overflow-y-hidden border-b border-[var(--border)]", fit?.[1]))}>
      {hit.item.pages.map((p) => {
        const on = p.href === hit.page.href;
        return (
          <Link key={p.href} href={p.href} aria-current={on ? "page" : undefined}
            className={cn("flex items-center whitespace-nowrap border-b-2 text-[13.5px]", bar ? "border-t-2 border-t-transparent px-3" : "-mb-px px-3.5 py-2.5", on ? "border-b-navy font-semibold text-navy" : "border-b-transparent font-medium text-ink-muted hover:text-navy")}>
            {p.label}
          </Link>
        );
      })}
    </nav>
  );
}
