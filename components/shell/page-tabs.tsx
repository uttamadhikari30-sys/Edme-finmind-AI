"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useOrg } from "@/components/shell/org-context";
import { cn } from "@/lib/utils";
import { locate, navFor } from "@/lib/nav";

/** Tabs for pages that share one menu item (e.g. the reconciliations). */
export default function PageTabs() {
  const { role, isMd } = useOrg();
  const hit = locate(navFor(role, isMd), usePathname());
  if (!hit || hit.item.pages.length < 2) return null;
  return (
    <nav aria-label={`${hit.item.label} pages`} className="mb-5 flex items-end gap-1 overflow-x-auto overflow-y-hidden border-b border-[var(--border)] no-print">
      {hit.item.pages.map((p) => {
        const on = p.href === hit.page.href;
        return (
          <Link
            key={p.href}
            href={p.href}
            aria-current={on ? "page" : undefined}
            className={cn(
              "whitespace-nowrap px-4 py-2.5 text-[13px] font-semibold border-b-2 -mb-px transition",
              on ? "border-navy text-navy" : "border-transparent text-ink-subtle hover:text-navy hover:border-[var(--border)]"
            )}
          >
            {p.label}
          </Link>
        );
      })}
    </nav>
  );
}
