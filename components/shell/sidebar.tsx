"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { ChevronRight, Star, X } from "lucide-react";
import NavIcon from "@/components/shell/nav-icon";
import { HOME, locate, navFor, type NavItem, type NavPage, type NavSection } from "@/lib/nav";
import { useOrg } from "@/components/shell/org-context";
import { ROLE_LABEL } from "@/lib/roles";
import type { Task } from "@/lib/tasks";
import { useMyPages } from "@/lib/ui/my-pages";
import { cn } from "@/lib/utils";

type Hit = NonNullable<ReturnType<typeof locate>>;
type Menu = { sections: NavSection[]; here: Hit | null; pinned: Hit[]; /** Actions waiting under a menu item. */ waiting: (item: string) => number; person: { name: string; role: string; initials: string } };

/** The main menu: a slim rail on a wide screen, a drawer on a phone or a tablet. */
export default function Sidebar({ userName, userRole, tasks }: { userName: string; userRole: string; tasks: Task[] }) {
  const org = useOrg(), sections = navFor(userRole, org), { pins } = useMyPages();
  const menu: Menu = {
    sections, here: locate(sections, usePathname()), pinned: pins.map((h) => locate(sections, h)).filter((h): h is Hit => !!h),
    waiting: (item) => tasks.filter((t) => t.menu === item).reduce((n, t) => n + t.count, 0),
    person: { name: userName || "User", role: userRole === "bh" && org.isMd ? "Managing Director" : ROLE_LABEL[userRole] ?? "Member", initials: (userName || "U").split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase() },
  };
  return <><Rail {...menu} /><Drawer {...menu} /></>;
}

const Count = ({ n }: { n: number }) => (n > 0 ? <span title="Pending actions" className="min-w-[20px] rounded-full bg-navy px-1.5 text-center text-[12px] font-bold leading-[20px] text-white">{n}</span> : null);
const Dot = ({ className }: { className?: string }) => <span title="Pending action" className={cn("h-2 w-2 rounded-full bg-[#FFD580]", className)} />;

/* ── The rail ─────────────────────────────────────────────────────────── */

/** One tile for each part of the software. Its pages are on a card beside it, which opens under the mouse, by a
 *  click or from the keyboard. A part with one page only is a link to it. */
function Rail({ sections, here, pinned, waiting, person }: Menu) {
  const pathname = usePathname(), rail = useRef<HTMLElement>(null), timer = useRef<ReturnType<typeof setTimeout>>();
  const [open, setOpen] = useState<{ id: string; /** By a click: it stays when the mouse leaves. */ kept: boolean } | null>(null);
  const later = (to: typeof open, ms: number) => { clearTimeout(timer.current); timer.current = setTimeout(() => setOpen(to), ms); };
  useEffect(() => { clearTimeout(timer.current); setOpen(null); }, [pathname]);
  useEffect(() => {
    if (!open) return;
    const tile = () => rail.current?.querySelector<HTMLElement>(`[data-tile="${open.id}"]`);
    const away = (e: PointerEvent) => !tile()?.parentElement?.contains(e.target as Node) && setOpen(null);
    const esc = (e: KeyboardEvent) => { if (e.key !== "Escape") return; if (rail.current?.contains(document.activeElement)) tile()?.focus(); setOpen(null); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  const tile = "fm-tile relative flex w-[88px] flex-col items-center gap-1.5 rounded-lg px-1 py-[11px] text-center text-[12.5px] font-medium leading-tight";
  const group = (id: string, label: string, icon: React.ReactNode, o: { active?: boolean; dot?: boolean }, pages: () => React.ReactNode) => {
    const shown = open?.id === id;
    return (
      <div key={id} onPointerEnter={(e) => e.pointerType === "mouse" && (shown ? clearTimeout(timer.current) : later({ id, kept: false }, open ? 180 : 80))}
        onPointerLeave={(e) => e.pointerType === "mouse" && (open?.kept && shown ? clearTimeout(timer.current) : later(null, 250))}
        onBlur={(e) => shown && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget as Node) && setOpen(null)}>
        <button type="button" data-tile={id} aria-expanded={shown} onClick={() => { clearTimeout(timer.current); setOpen(shown && open.kept ? null : { id, kept: true }); }} className={cn(tile, o.active && "active")}>
          {icon}{label}{o.dot && <Dot className="absolute right-5 top-2" />}
        </button>
        {shown && <Fly title={label}>{pages()}</Fly>}
      </div>
    );
  };

  return (
    <aside ref={rail} className="fm-sidebar fixed bottom-0 left-0 top-0 z-[100] hidden w-[104px] flex-col lg:flex print:hidden">
      <nav aria-label="Main menu" className="flex flex-1 flex-col items-center gap-1 overflow-y-auto px-2 py-3">
        <Link href={HOME.href} aria-current={pathname === HOME.href ? "page" : undefined} className={cn(tile, pathname === HOME.href && "active")}><NavIcon id="dashboard" className="h-[21px] w-[21px]" />{HOME.label}</Link>
        {pinned.length > 0 && group("pinned", "Pinned", <Star className="h-[21px] w-[21px]" strokeWidth={1.9} aria-hidden />, {}, () => <div className="w-[260px] py-1.5">{pinned.map((p) => <Page key={p.page.href} page={p.page} on={here?.page.href === p.page.href} />)}</div>)}
        {sections.map((s) => {
          const pages = s.items.flatMap((i) => i.pages), icon = <NavIcon id={s.id} className="h-[21px] w-[21px]" />, active = here?.section.id === s.id, dot = s.items.some((i) => waiting(i.id) > 0);
          if (pages.length === 1) return <Link key={s.id} href={pages[0].href} title={pages[0].label} aria-label={`${s.label}: ${pages[0].label}`} aria-current={active ? "page" : undefined} className={cn(tile, active && "active")}>{icon}{s.label}{dot && <Dot className="absolute right-5 top-2" />}</Link>;
          return group(s.id, s.label, icon, { active, dot }, () => (
            <div className="flex">
              {columns(s.items).map((col, c) => (
                <div key={c} className={cn("w-[260px]", c > 0 && "ml-2 border-l border-[var(--border-2)] pl-2")}>
                  {col.map((item, i) => (
                    <div key={item.id} className={cn("py-1.5", i > 0 && "border-t border-[var(--border-2)]")}>
                      {item.pages.length > 1 && item.label !== item.pages[0].label && <p className="flex items-center justify-between px-3 pb-1 pt-1.5 text-[12.5px] text-ink-subtle">{item.label}<Count n={waiting(item.id)} /></p>}
                      {item.pages.map((p, k) => <Page key={p.href} page={p} on={here?.page.href === p.href} count={k === 0 && (item.pages.length === 1 || item.label === p.label) ? waiting(item.id) : 0} />)}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ));
        })}
      </nav>
      <div className="flex flex-shrink-0 flex-col items-center gap-1.5 px-2 pb-4 pt-3 text-center leading-tight">
        <span aria-hidden className="grid h-9 w-9 place-items-center rounded-full bg-white/15 text-[12.5px] font-bold text-white">{person.initials}</span>
        <span className="text-[12.5px] font-medium text-white [overflow-wrap:anywhere] [@media(max-height:680px)]:sr-only">{person.name}</span>
        <span className="text-[12.5px] text-white/65 [@media(max-height:680px)]:sr-only">{person.role}</span>
      </div>
    </aside>
  );
}

const Page = ({ page, on, count = 0 }: { page: NavPage; on: boolean; count?: number }) => (
  <Link href={page.href} aria-current={on ? "page" : undefined} className={cn("flex items-center justify-between gap-2 rounded-md px-3 py-[7px] text-[13.5px] leading-snug", on ? "bg-navy/[0.09] font-semibold text-navy" : "text-ink hover:bg-navy/[0.06] hover:text-navy")}>{page.label}<Count n={count} /></Link>
);

/** The card beside a tile. It stays inside the window, and the way from the tile to it is part of it. */
function Fly({ title, children }: { title: string; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null), [top, setTop] = useState<number | null>(null);
  useLayoutEffect(() => {
    const put = () => setTop(Math.max(8, Math.min(box.current!.previousElementSibling!.getBoundingClientRect().top, innerHeight - box.current!.offsetHeight - 8)));
    put();
    window.addEventListener("resize", put);
    return () => window.removeEventListener("resize", put);
  }, []);
  return (
    <div ref={box} className="fixed left-[96px] pl-3 text-left" style={{ top: top ?? 0, visibility: top === null ? "hidden" : undefined }}>
      <div className="max-h-[calc(100vh-16px)] overflow-y-auto rounded-[10px] border border-[var(--border)] bg-card p-2 shadow-deep">
        <p className="px-3 pb-1.5 pt-1.5 font-serif text-[17px] font-semibold text-ink">{title}</p>
        {children}
      </div>
    </div>
  );
}

/** The items of a part, in one column or in two of about the same height. */
function columns(items: NavItem[]): NavItem[][] {
  const tall = (list: NavItem[]) => list.reduce((n, i) => n + i.pages.length + 1, 0);
  if (tall(items) <= 13) return [items];
  const at = items.slice(1).reduce((best, _, k) => (Math.max(tall(items.slice(0, k + 1)), tall(items.slice(k + 1))) < Math.max(tall(items.slice(0, best)), tall(items.slice(best))) ? k + 1 : best), 1);
  return [items.slice(0, at), items.slice(at)];
}

/* ── The drawer ───────────────────────────────────────────────────────── */

/** One part open at a time keeps the menu to a single glance; it follows the page you are on. A short menu stays fully open. */
function Drawer({ sections, here, pinned, waiting, person }: Menu) {
  const pathname = usePathname(), allOpen = sections.reduce((n, s) => n + s.items.length, 0) <= 8;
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
  const row = "fm-sb-item flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13.5px]";

  return (
    <div className="lg:hidden print:hidden">
      {drawer && <div className="fixed inset-0 z-[99] bg-black/50" onClick={() => setDrawer(false)} />}
      <aside className={cn("fm-sidebar fixed bottom-0 left-0 top-0 z-[100] flex w-[272px] flex-col transition-[transform,visibility] duration-200", drawer ? "visible translate-x-0" : "invisible -translate-x-full")}>
        <div className="flex h-[60px] flex-shrink-0 items-center gap-3 border-b border-white/[0.07] px-5">
          <Image src="/edme-logo.png" alt="Edme Insurance Brokers" width={120} height={30} style={{ filter: "brightness(0) invert(1)", opacity: 0.95, height: "28px", width: "auto" }} />
          <span className="border-l border-white/20 pl-3 font-serif text-[14.5px] font-bold text-white">FINMIND AI</span>
          <button type="button" aria-label="Close the menu" onClick={() => setDrawer(false)} className="ml-auto text-white/70 hover:text-white"><X className="h-5 w-5" aria-hidden /></button>
        </div>
        <nav aria-label="Main menu" className="flex-1 overflow-y-auto px-2 py-3">
          <Link href={HOME.href} aria-current={pathname === HOME.href ? "page" : undefined} className={cn(row, "font-semibold", pathname === HOME.href ? "active" : "text-white/85")}><NavIcon id="dashboard" className="h-[18px] w-[18px] opacity-85" />{HOME.label}</Link>
          {pinned.length > 0 && (
            <div className="mt-3">
              <p className="flex items-center gap-1.5 px-3 pb-1 text-[12.5px] font-semibold text-white/60"><Star className="h-3 w-3 fill-current" aria-hidden /> Pinned</p>
              {pinned.map((p) => <Link key={p.page.href} href={p.page.href} className={cn(row, "py-[7px] font-medium", here?.page.href === p.page.href ? "active" : "text-white/75")}><NavIcon id={p.item.id} className="h-4 w-4 opacity-75" /><span className="leading-snug [text-wrap:balance]">{p.page.label}</span></Link>)}
              <div className="mx-3 mt-3 border-t border-white/[0.08]" />
            </div>
          )}
          {sections.map((s) => {
            const shown = allOpen || open === s.id;
            return (
              <div key={s.id} className="mt-1">
                <button type="button" aria-expanded={shown} onClick={() => !allOpen && setOpen(shown ? null : s.id)} className={cn("flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13.5px] font-semibold hover:bg-white/[0.06]", shown || here?.section.id === s.id ? "text-white" : "text-white/85")}>
                  <NavIcon id={s.id} className="h-[18px] w-[18px] opacity-85" />
                  <span className="flex-1">{s.label}</span>
                  {!shown && s.items.some((i) => waiting(i.id)) && <Dot />}
                  {!allOpen && <ChevronRight className={cn("h-4 w-4 text-white/50 transition-transform", shown && "rotate-90")} aria-hidden />}
                </button>
                {shown && (
                  <div className="mb-2 ml-[21px] mt-0.5 border-l border-white/[0.12] pl-2">
                    {s.items.map((item) => (
                      <Link key={item.id} href={item.pages[0].href} className={cn(row, "py-[7px] font-medium", here?.item.id === item.id ? "active" : "text-white/70")}>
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
          <span aria-hidden className="grid h-9 w-9 flex-shrink-0 place-items-center rounded-full bg-white/15 text-[12.5px] font-bold text-white">{person.initials}</span>
          <div className="min-w-0 flex-1 leading-tight"><div className="truncate text-[13px] font-semibold text-white">{person.name}</div><div className="text-[12.5px] text-white/65">{person.role}</div></div>
        </div>
      </aside>
    </div>
  );
}
