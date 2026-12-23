"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { HOME, locate, navFor } from "@/lib/nav";

export default function Sidebar({ userName, userRole, badges = {} }: { userName: string; userRole: string; badges?: Record<string, number> }) {
  const pathname = usePathname();
  const sections = navFor(userRole);
  const here = locate(sections, pathname);
  // One section open at a time keeps the menu to a single glance; it follows the
  // page you are on. Short menus (Business Heads) stay fully open.
  const allOpen = sections.reduce((n, s) => n + s.items.length, 0) <= 8;
  const [open, setOpen] = useState<string | null>(here?.section.id ?? null);
  useEffect(() => {
    if (here) setOpen(here.section.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [here?.section.id]);
  const now = new Date();
  const fyStart = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const fyLabel = `FY ${fyStart}-${String(fyStart + 1).slice(2)}`;
  const initials = (userName || "U")
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <aside className="fm-sidebar fixed left-0 top-0 bottom-0 w-[256px] flex flex-col z-[100]">
      {/* Logo */}
      <div className="px-5 py-4 border-b border-white/[0.06]">
        <Image
          src="/edme-logo.png"
          alt="Edme Insurance Brokers"
          width={160}
          height={40}
          priority
          style={{ filter: "brightness(0) invert(1)", opacity: 0.93, height: "32px", width: "auto" }}
        />
        <div className="mt-2 text-[14px] font-serif font-bold text-white tracking-tight leading-none">
          FINMIND <span style={{ color: "#ED1B2F" }}>AI</span>
        </div>
        <div className="text-[9px] tracking-[2px] uppercase text-white/30 mt-1">
          Edme Platform MIS · v1.0
        </div>
      </div>

      {/* User block */}
      <div className="px-4 py-3 border-b border-white/[0.06] flex items-center gap-2.5">
        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-edred to-edred-600 flex items-center justify-center text-[12px] font-bold text-white flex-shrink-0">
          {initials}
        </div>
        <div className="min-w-0">
          <div className="text-[12.5px] font-semibold text-white truncate">{userName || "User"}</div>
          <div className="text-[9.5px] text-white/40 bg-card/10 px-1.5 py-0.5 rounded inline-block mt-0.5 uppercase tracking-wider">
            {userRole || "Member"}
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto py-2">
        <Link
          href={HOME.href}
          className={cn("fm-sb-item flex items-center gap-2.5 px-4 py-2.5 mx-2 rounded-lg text-[13.5px] font-bold", pathname === HOME.href ? "active" : "text-white/85")}
        >
          <span className="w-5 text-center text-[15px]">🏠</span>
          <span>{HOME.label}</span>
        </Link>
        {sections.map((s) => {
          const shown = allOpen || open === s.id;
          const inside = here?.section.id === s.id;
          return (
            <div key={s.id} className="mt-1">
              <button
                type="button"
                aria-expanded={shown}
                onClick={() => !allOpen && setOpen(shown ? null : s.id)}
                className={cn(
                  "w-[calc(100%-16px)] mx-2 px-4 py-2.5 rounded-lg flex items-center gap-2.5 text-left transition hover:bg-white/[0.06]",
                  shown && "bg-white/[0.04]"
                )}
              >
                <span className="w-5 text-center text-[15px]">{s.icon}</span>
                <span className={cn("flex-1 text-[14px] font-extrabold tracking-[0.3px]", shown || inside ? "text-white" : "text-white/85")}>{s.label}</span>
                {!shown && s.items.some((i) => badges[i.id]) && <span className="w-2 h-2 rounded-full bg-[#FFD580]" title="Something is waiting for you" />}
                {!allOpen && <span className={cn("text-[10px] text-white/50 transition-transform", shown && "rotate-90")}>▶</span>}
              </button>
              {shown && (
                <div className="mt-0.5 mb-2 ml-[27px] mr-2 pl-2 border-l border-white/[0.12]">
                  {s.items.map((item) => (
                    <Link
                      key={item.id}
                      href={item.pages[0].href}
                      className={cn(
                        "fm-sb-item flex items-center gap-2 px-3 py-[7px] rounded-lg text-[12.5px] font-medium",
                        here?.item.id === item.id ? "active" : "text-white/65"
                      )}
                    >
                      <span className="w-4 text-center text-[13px]">{item.icon}</span>
                      <span className="truncate flex-1">{item.label}</span>
                      {!!badges[item.id] && <span title="Waiting for approval" className="min-w-[20px] rounded-full bg-[#FFD580] px-1.5 text-center text-[11px] font-bold text-[#1b2a4a]">{badges[item.id]}</span>}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Footer status */}
      <div className="p-3 border-t border-white/[0.06]">
        <div className="flex items-center gap-2 px-2.5 py-2 rounded-lg border border-edgreen/30 bg-edgreen/10">
          <span className="w-1.5 h-1.5 rounded-full bg-edgreen animate-blink" />
          <span className="text-[10.5px] text-white/50">Books: Open · {fyLabel}</span>
        </div>
      </div>
    </aside>
  );
}
