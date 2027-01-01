"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { ChevronRight, Star, X } from "lucide-react";
import NavIcon from "@/components/shell/nav-icon";
import { HOME, locate, navFor } from "@/lib/nav";
import { useOrg } from "@/components/shell/org-context";
import { ROLE_LABEL } from "@/lib/roles";
import type { Task } from "@/lib/tasks";
import { useMyPages } from "@/lib/ui/my-pages";
import { cn } from "@/lib/utils";

/** The main menu. A part of it opens in place, below its own name, so the page beside it stays in view. One part is
 *  open at a time, which keeps the menu to a single glance, and it follows the page you are on. A short menu (Business
 *  Heads) stays fully open. On a phone or a small tablet the menu is a drawer. */
export default function Sidebar({ userName, userRole, tasks }: { userName: string; userRole: string; tasks: Task[] }) {
  const pathname = usePathname(), org = useOrg(), sections = navFor(userRole, org), here = locate(sections, pathname), { pins } = useMyPages();
  const pinned = pins.map((h) => locate(sections, h)).filter((h): h is NonNullable<typeof h> => !!h);
  const waiting = (item: string) => tasks.filter((t) => t.menu === item).reduce((n, t) => n + t.count, 0);
  const allOpen = sections.reduce((n, s) => n + s.items.length, 0) <= 8;
  const [open, setOpen] = useState<string | null>(here?.section.id ?? null), [drawer, setDrawer] = useState(false);
  useEffect(() => {
    if (here) setOpen(here.section.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [here?.section.id]);
  useEffect(() => setDrawer(false), [pathname]);
  useEffect(() => {
    const show = () => setDrawer(true);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setDrawer(false);
    window.addEventListener("fm:menu", show);
    window.addEventListener("keydown", esc);
    return () => { window.removeEventListener("fm:menu", show); window.removeEventListener("keydown", esc); };
  }, []);

  const initials = (userName || "U").split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  const row = "fm-sb-item flex items-center gap-2.5 rounded-lg px-3 py-[7px] text-[13.5px] font-medium", head = "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[14.5px] font-semibold";

  return (
    <>
      {drawer && <div className="fixed inset-0 z-[99] bg-black/50 lg:hidden" onClick={() => setDrawer(false)} />}
      <aside className={cn("fm-sidebar fixed bottom-0 left-0 top-0 z-[100] flex w-[256px] flex-col transition-[transform,visibility] duration-200 lg:visible lg:translate-x-0 print:hidden", drawer ? "visible translate-x-0" : "invisible -translate-x-full")}>
        <div className="flex h-[60px] flex-shrink-0 items-center border-b border-white/[0.07] px-5">
          <Link href={HOME.href} className="flex items-center gap-3">
            <Image src="/edme-logo.png" alt="Edme Insurance Brokers" width={120} height={30} priority style={{ filter: "brightness(0) invert(1)", opacity: 0.95, height: "25px", width: "auto" }} />
            <span className="whitespace-nowrap border-l border-white/20 pl-3 font-serif text-[14.5px] font-bold text-white">FINMIND AI</span>
          </Link>
          <button type="button" aria-label="Close the menu" onClick={() => setDrawer(false)} className="-mr-2 ml-auto grid h-9 w-9 place-items-center text-white/70 hover:text-white lg:hidden"><X className="h-5 w-5" aria-hidden /></button>
        </div>

        <nav aria-label="Main menu" className="flex-1 overflow-y-auto px-2 py-3">
          <Link href={HOME.href} aria-current={pathname === HOME.href ? "page" : undefined} className={cn("fm-sb-item", head, pathname === HOME.href ? "active" : "text-white/85")}>
            <NavIcon id="dashboard" className="h-[19px] w-[19px] opacity-85" />{HOME.label}
          </Link>

          {pinned.length > 0 && (
            <div className="mt-3">
              <p className="flex items-center gap-1.5 px-3 pb-1 text-[12.5px] font-semibold text-white/60"><Star className="h-3 w-3 fill-current" aria-hidden /> Pinned</p>
              {pinned.map((p) => (
                <Link key={p.page.href} href={p.page.href} className={cn(row, here?.page.href === p.page.href ? "active" : "text-white/75")}>
                  <NavIcon id={p.item.id} className="h-4 w-4 opacity-75" /><span className="leading-snug [text-wrap:balance]">{p.page.label}</span>
                </Link>
              ))}
              <div className="mx-3 mt-3 border-t border-white/[0.08]" />
            </div>
          )}

          {sections.map((s) => {
            const shown = allOpen || open === s.id;
            return (
              <div key={s.id} className="mt-1">
                <button type="button" aria-expanded={shown} onClick={() => !allOpen && setOpen(shown ? null : s.id)} className={cn(head, "hover:bg-white/[0.06]", shown || here?.section.id === s.id ? "text-white" : "text-white/85")}>
                  <NavIcon id={s.id} className="h-[19px] w-[19px] opacity-85" />
                  <span className="flex-1">{s.label}</span>
                  {!shown && s.items.some((i) => waiting(i.id)) && <span className="h-2 w-2 rounded-full bg-[#FFD580]" title="Pending action" />}
                  {!allOpen && <ChevronRight className={cn("h-4 w-4 text-white/50 transition-transform", shown && "rotate-90")} aria-hidden />}
                </button>
                {shown && (
                  <div className="mb-2 ml-[21px] mt-0.5 border-l border-white/[0.12] pl-2">
                    {s.items.map((item) => (
                      <Link key={item.id} href={item.pages[0].href} className={cn(row, here?.item.id === item.id ? "active" : "text-white/75")}>
                        <span className="flex-1 leading-snug [text-wrap:balance]">{item.label}</span>
                        {waiting(item.id) > 0 && <span title="Pending actions" className="min-w-[20px] rounded-full bg-[#FFD580] px-1.5 text-center text-[12px] font-bold text-[#1b2a4a]">{waiting(item.id)}</span>}
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5 border-t border-white/[0.08] p-3">
          <span aria-hidden className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-full bg-white/15 text-[12.5px] font-bold text-white">{initials}</span>
          <div className="min-w-0 flex-1 leading-tight">
            <div className="truncate text-[13.5px] font-semibold text-white">{userName || "User"}</div>
            <div className="text-[12.5px] text-white/65">{userRole === "bh" && org.isMd ? "Managing Director" : ROLE_LABEL[userRole] ?? "Member"}</div>
          </div>
        </div>
      </aside>
    </>
  );
}
