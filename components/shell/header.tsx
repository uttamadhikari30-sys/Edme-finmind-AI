"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import CurrencySelector from "@/components/shell/currency-selector";
import UnitSelector from "@/components/shell/unit-selector";
import ThemeSwitcher from "@/components/shell/theme-switcher";
import MayaButton from "@/components/maya/maya-button";

export default function Header({
  title,
  subtitle,
  orgName,
}: {
  title: string;
  subtitle?: string;
  orgName: string;
}) {
  const router = useRouter();
  const supabase = createClient();

  async function signOut() {
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const now = new Date();
  const today = now.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  const fyStart = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const fyLabel = `FY ${fyStart}-${String(fyStart + 1).slice(2)}`;

  return (
    <header className="fixed left-[256px] right-0 top-0 h-[66px] bg-card/70 backdrop-blur-xl backdrop-saturate-150 border-b border-[var(--glass-brd)] z-[90] flex items-center px-5 gap-3 shadow-[0_6px_24px_rgba(28,54,135,0.08)]">
      <div className="min-w-[160px] max-w-[280px] flex-shrink-0">
        <div className="font-serif text-[19px] font-bold text-navy leading-tight truncate">{title}</div>
        <div className="text-[10px] text-ink-subtle truncate">
          {subtitle || `${fyLabel} · ${today} · ${orgName}`}
        </div>
      </div>

      <div className="flex-1" />

      <button
        onClick={() => window.dispatchEvent(new Event("fm:command-open"))}
        title="Search · ⌘K"
        className="hidden sm:flex items-center gap-2 pl-2.5 pr-2 py-1.5 rounded-lg border border-[var(--border)] bg-bg-alt text-ink-subtle text-[11.5px] font-medium hover:border-navy hover:text-navy transition"
      >
        <span className="text-[13px]">🔎</span>
        <span>Search…</span>
        <kbd className="text-[10px] font-semibold text-ink-subtle bg-card border border-[var(--border)] rounded px-1.5 py-0.5">
          ⌘K
        </kbd>
      </button>

      <CurrencySelector />
      <UnitSelector />
      <ThemeSwitcher />
      <MayaButton />

      <button
        onClick={signOut}
        className="px-3 py-1.5 rounded-lg bg-[#ED1B2F] text-white text-[11.5px] font-semibold hover:bg-[#b8101f] transition shadow-[0_4px_14px_rgba(237,27,47,0.30)]"
      >
        Sign out
      </button>
    </header>
  );
}
