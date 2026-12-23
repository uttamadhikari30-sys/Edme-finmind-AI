"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useOrg } from "@/components/shell/org-context";
import { HOME, NAV_SECTIONS, navFor } from "@/lib/nav";
import { createClient } from "@/lib/supabase/client";

/* ============================================================================
 * ⌘K Command Palette — instant global search & navigation across every page,
 * a drill-in to any business vertical, and quick actions (theme, sign out).
 * Open with ⌘K / Ctrl+K (or the header search button). Keyboard-driven.
 * ========================================================================== */

type Page = { label: string; href: string; group: string; kw?: string };

/** Every page the role can open, straight from the menu definition. */
const pagesFor = (role: string): Page[] => [
  { label: HOME.label, href: HOME.href, group: "Overview", kw: HOME.kw },
  ...navFor(role).flatMap((s) =>
    s.items.flatMap((i) =>
      i.pages.map((p) => ({ label: p.label, href: p.href, group: s.label, kw: [i.pages.length > 1 ? i.label : "", p.kw ?? ""].filter(Boolean).join(" · ") }))
    )
  ),
];

const THEMES = [
  { id: "original", label: "Edme (Original)", swatch: "#1C3687" },
  { id: "emerald", label: "Emerald", swatch: "#047857" },
  { id: "purple", label: "Royal Purple", swatch: "#6d28d9" },
  { id: "slate", label: "Slate", swatch: "#334155" },
  { id: "teal", label: "Ocean Teal", swatch: "#0f766e" },
  { id: "crimson", label: "Crimson", swatch: "#9f1239" },
];

const GROUP_ORDER = ["Overview", ...NAV_SECTIONS.map((s) => s.label), "Verticals", "Actions"];

type Item = { id: string; label: string; sub?: string; group: string; icon: string; swatch?: string; run: () => void };

export default function CommandPalette() {
  const router = useRouter();
  const { orgId, role } = useOrg();
  const isBH = (role || "").toLowerCase() === "bh";

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [verticals, setVerticals] = useState<{ id: string; code: string; name: string }[]>([]);
  const [loadedVerticals, setLoadedVerticals] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    setQuery("");
    setActive(0);
  }, []);

  function applyTheme(id: string) {
    if (id === "original") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", id);
    try {
      localStorage.setItem("fm-theme", id);
    } catch {}
  }

  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.push("/login");
    router.refresh();
  }

  // Global open/close shortcut + header-button custom event.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K")) {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    }
    function onOpenEvent() {
      setOpen(true);
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("fm:command-open", onOpenEvent as EventListener);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("fm:command-open", onOpenEvent as EventListener);
    };
  }, []);

  // Focus input + lazy-load verticals when opened.
  useEffect(() => {
    if (!open) return;
    setActive(0);
    const t = setTimeout(() => inputRef.current?.focus(), 20);
    if (!loadedVerticals && !isBH) {
      setLoadedVerticals(true);
      createClient()
        .from("business_units")
        .select("id, code, name")
        .eq("org_id", orgId)
        .order("code")
        .then(({ data }) => setVerticals((data as any[]) ?? []));
    }
    return () => clearTimeout(t);
  }, [open, loadedVerticals, isBH, orgId]);

  const items: Item[] = useMemo(() => {
    const go = (href: string) => () => {
      router.push(href);
      close();
    };
    const pages = pagesFor(role).map<Item>((p) => ({
      id: `page:${p.href}`,
      label: p.label,
      sub: `${p.group}${p.kw ? " · " + p.kw : ""}`,
      group: p.group,
      icon: "›",
      run: go(p.href),
    }));
    const verts = verticals.map<Item>((v) => ({
      id: `bu:${v.id}`,
      label: v.name,
      sub: `Open ${v.code} dashboard`,
      group: "Verticals",
      icon: "◆",
      run: go(`/dashboard?bu=${v.id}`),
    }));
    const themeActions = THEMES.map<Item>((t) => ({
      id: `theme:${t.id}`,
      label: `Theme — ${t.label}`,
      sub: "Switch appearance",
      group: "Actions",
      icon: "🎨",
      swatch: t.swatch,
      run: () => {
        applyTheme(t.id);
        close();
      },
    }));
    const signOutAction: Item = {
      id: "action:signout",
      label: "Sign out",
      sub: "End your session",
      group: "Actions",
      icon: "⎋",
      run: () => {
        close();
        signOut();
      },
    };
    return [...pages, ...verts, ...themeActions, signOutAction];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verticals, role]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matched = !q
      ? items
      : items.filter((it) => `${it.label} ${it.sub ?? ""} ${it.group}`.toLowerCase().includes(q));
    return matched.sort((a, b) => {
      const ga = GROUP_ORDER.indexOf(a.group);
      const gb = GROUP_ORDER.indexOf(b.group);
      if (ga !== gb) return ga - gb;
      return 0;
    });
  }, [items, query]);

  // Keep active index in range + scroll it into view.
  useEffect(() => {
    if (active >= filtered.length) setActive(Math.max(0, filtered.length - 1));
  }, [filtered.length, active]);
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [active]);

  function onInputKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      filtered[active]?.run();
    }
  }

  if (!open) return null;

  // Build display rows with group headers interleaved.
  const rows: { header?: string; item?: Item; idx?: number }[] = [];
  let lastGroup = "";
  filtered.forEach((it, i) => {
    if (it.group !== lastGroup) {
      rows.push({ header: it.group });
      lastGroup = it.group;
    }
    rows.push({ item: it, idx: i });
  });

  return (
    <div
      className="fixed inset-0 z-[300] flex items-start justify-center bg-black/40 backdrop-blur-sm p-4 pt-[12vh]"
      onClick={close}
    >
      <div
        className="w-full max-w-xl bg-card rounded-2xl shadow-deep border border-[var(--border)] overflow-hidden animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search input */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--border)]">
          <span className="text-ink-subtle text-[15px]">🔎</span>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onInputKey}
            placeholder="Search pages, verticals, actions…"
            className="flex-1 bg-transparent outline-none text-[14px] text-ink placeholder:text-ink-subtle"
          />
          <kbd className="text-[10px] font-semibold text-ink-subtle bg-bg-alt border border-[var(--border)] rounded px-1.5 py-0.5">
            Esc
          </kbd>
        </div>

        {/* Results */}
        <div ref={listRef} className="max-h-[52vh] overflow-y-auto py-1.5">
          {filtered.length === 0 && (
            <div className="px-4 py-8 text-center text-[12.5px] text-ink-subtle">No matches for “{query}”.</div>
          )}
          {rows.map((r, i) =>
            r.header ? (
              <div key={`h-${i}`} className="px-4 pt-2.5 pb-1 text-[9.5px] uppercase tracking-[1.5px] font-bold text-ink-subtle">
                {r.header}
              </div>
            ) : (
              <button
                key={r.item!.id}
                data-idx={r.idx}
                onMouseEnter={() => setActive(r.idx!)}
                onClick={() => r.item!.run()}
                className={`w-full flex items-center gap-3 px-4 py-2 text-left transition ${
                  r.idx === active ? "bg-navy/[0.06]" : "hover:bg-bg-alt"
                }`}
              >
                <span
                  className="flex-shrink-0 w-6 h-6 rounded-md flex items-center justify-center text-[12px]"
                  style={r.item!.swatch ? { background: r.item!.swatch, color: "#fff" } : undefined}
                >
                  {r.item!.swatch ? "" : r.item!.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={`block text-[13px] font-semibold truncate ${r.idx === active ? "text-navy" : "text-ink"}`}>
                    {r.item!.label}
                  </span>
                  {r.item!.sub && <span className="block text-[10.5px] text-ink-subtle truncate">{r.item!.sub}</span>}
                </span>
                {r.idx === active && (
                  <kbd className="flex-shrink-0 text-[10px] font-semibold text-navy bg-navy/10 rounded px-1.5 py-0.5">↵</kbd>
                )}
              </button>
            )
          )}
        </div>

        {/* Footer hint */}
        <div className="flex items-center gap-3 px-4 py-2 border-t border-[var(--border)] bg-bg-alt/50 text-[10px] text-ink-subtle">
          <span><kbd className="font-semibold">↑↓</kbd> navigate</span>
          <span><kbd className="font-semibold">↵</kbd> open</span>
          <span><kbd className="font-semibold">Esc</kbd> close</span>
          <span className="ml-auto font-semibold text-navy">FINMIND Command</span>
        </div>
      </div>
    </div>
  );
}
