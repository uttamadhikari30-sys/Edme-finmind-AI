"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { useOrg } from "@/components/shell/org-context";
import { HOME, NAV_SECTIONS, navFor } from "@/lib/nav";
import { createClient } from "@/lib/supabase/client";
import { setAppearance, THEMES } from "@/lib/ui/appearance";
import { useMyPages } from "@/lib/ui/my-pages";
import { ASSISTANT } from "@/lib/ui/assistant";
import { plAskedFor } from "@/lib/pl/ask";
import { useSignOut } from "@/components/shell/sign-out";
import { okToLeave } from "@/lib/ui/unsaved";

/* ============================================================================
 * Ctrl+K search — instant global search & navigation across every page,
 * a drill-in to any business vertical, and quick actions (theme, sign out).
 * Open with Ctrl+K (or the header search button). Keyboard-driven.
 * ========================================================================== */

type Page = { label: string; href: string; group: string; kw?: string };

/** Every page the role can open, straight from the menu definition. */
const pagesFor = (role: string, isMd?: boolean): Page[] => [
  { label: HOME.label, href: HOME.href, group: "Overview", kw: HOME.kw },
  ...navFor(role, isMd).flatMap((s) =>
    s.items.flatMap((i) =>
      i.pages.map((p) => ({ label: p.label, href: p.href, group: s.label, kw: [i.pages.length > 1 ? i.label : "", p.kw ?? ""].filter(Boolean).join(" · ") }))
    )
  ),
];

const GROUP_ORDER = ["Pinned", "Recent", "Overview", ...NAV_SECTIONS.map((s) => s.label), "Verticals", "Actions"];

type Item = { id: string; label: string; sub?: string; group: string; run: () => void };

export default function CommandPalette() {
  const router = useRouter();
  const mine = useMyPages();
  const { orgId, role, isMd, structure } = useOrg();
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

  const signOut = useSignOut();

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
    const go = (href: string) => async () => {
      close();
      if (await okToLeave()) router.push(href);
    };
    const pages = pagesFor(role, isMd).map<Item>((p) => ({
      id: `page:${p.href}`,
      label: p.label,
      sub: `${p.group}${p.kw ? " · " + p.kw : ""}`,
      group: p.group,
      run: go(p.href),
    }));
    const verts = verticals.map<Item>((v) => ({
      id: `bu:${v.id}`,
      label: v.name,
      sub: `Open ${v.code} dashboard`,
      group: "Verticals",
      run: go(`/dashboard?bu=${v.id}`),
    }));
    const themeActions = (["light", "dark"] as const).map<Item>((mode) => ({
      id: `mode:${mode}`,
      label: mode === "light" ? "Light mode" : "Dark mode",
      sub: "Change the display mode",
      group: "Actions",
      run: () => {
        setAppearance({ mode });
        close();
      },
    }));
    const looks = THEMES.map<Item>((t) => ({ id: `theme:${t.id}`, label: `${t.label} theme`, sub: "Change the theme", group: "Actions", run: () => { setAppearance({ theme: t.id }); close(); } }));
    const signOutAction: Item = {
      id: "action:signout",
      label: "Sign out",
      sub: "End your session",
      group: "Actions",
      run: () => {
        close();
        signOut();
      },
    };
    const again = (hrefs: string[], group: string) =>
      hrefs.flatMap((h) => {
        const p = pages.find((x) => x.id === `page:${h}`);
        return p ? [{ ...p, id: `${group}:${h}`, group, sub: p.group }] : [];
      });
    return [...again(mine.pins, "Pinned"), ...again(mine.recent.filter((h) => !mine.pins.includes(h)), "Recent"), ...pages, ...verts, ...themeActions, ...looks, signOutAction];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verticals, role, isMd, mine]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [...items].sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
    // Best match first: name starts with it, a word starts with it, name has it, then keywords.
    const words = q.split(/\s+/);
    const score = (it: Item) => {
      const name = it.label.toLowerCase(), all = `${name} ${it.sub ?? ""} ${it.group}`.toLowerCase();
      if (!words.every((w) => all.includes(w))) return -1;
      return name.startsWith(q) ? 0 : name.split(/[^a-z0-9]+/).some((x) => x.startsWith(q)) ? 1 : name.includes(q) ? 2 : words.every((w) => name.includes(w)) ? 3 : 4;
    };
    const hits = items
      .filter((it) => it.group !== "Pinned" && it.group !== "Recent")
      .map((it, i) => ({ it, i, s: score(it) }))
      .filter((x) => x.s >= 0)
      .sort((a, b) => a.s - b.s || a.i - b.i)
      .map((x) => x.it);
    const ask: Item = { id: "ask", label: `Ask ${ASSISTANT}: ${query.trim()}`, sub: "Answer from your MIS and AOP figures", group: ASSISTANT, run: () => { window.dispatchEvent(new CustomEvent("fm:assistant", { detail: query.trim() })); close(); } };
    // A P&L in words opens as that P&L.
    const href = plAskedFor(query, structure), pl: Item[] = href ? [{ id: "pl", label: `P&L: ${query.trim()}`, sub: "Open in P&L Builder", group: "P&L Builder", run: async () => { close(); if (await okToLeave()) router.push(href); } }] : [];
    // A question goes to the assistant first; a page name goes to the page.
    return words.length > 3 || q.endsWith("?") ? [...pl, ask, ...hits] : [...hits, ...pl, ask];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, query, close, structure]);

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
    if (!query.trim() && it.group !== lastGroup) {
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
        role="dialog"
        aria-modal="true"
        aria-label="Search"
        className="w-full max-w-xl bg-card rounded-2xl shadow-deep border border-[var(--border)] overflow-hidden animate-fade-up"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search input */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[var(--border)]">
          <Search className="h-4 w-4 text-ink-subtle" aria-hidden />
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onInputKey}
            placeholder="Search for a page or vertical, or ask a question"
            aria-label="Search"
            className="flex-1 bg-transparent outline-none text-[14px] text-ink placeholder:text-ink-subtle"
          />
          <kbd className="text-[11px] font-semibold text-ink-subtle bg-bg-alt border border-[var(--border)] rounded px-1.5 py-0.5">
            Esc
          </kbd>
        </div>

        {/* Results */}
        <div ref={listRef} className="max-h-[52vh] overflow-y-auto py-1.5">
          {rows.map((r, i) =>
            r.header ? (
              <div key={`h-${i}`} className="px-4 pt-2.5 pb-1 text-[11px] uppercase tracking-[1.5px] font-bold text-ink-subtle">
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
                <span className="min-w-0 flex-1">
                  <span className={`block text-[13px] font-semibold truncate ${r.idx === active ? "text-navy" : "text-ink"}`}>
                    {r.item!.label}
                  </span>
                  {r.item!.sub && <span className="block text-[11px] text-ink-subtle truncate">{r.item!.sub}</span>}
                </span>
                {r.idx === active && (
                  <kbd className="flex-shrink-0 text-[11px] font-semibold text-navy bg-navy/10 rounded px-1.5 py-0.5">↵</kbd>
                )}
              </button>
            )
          )}
        </div>

        {/* Footer hint */}
        <div className="flex items-center gap-3 px-4 py-2 border-t border-[var(--border)] bg-bg-alt/50 text-[11px] text-ink-subtle">
          <span><kbd className="font-semibold">↑↓</kbd> navigate</span>
          <span><kbd className="font-semibold">↵</kbd> open</span>
          <span><kbd className="font-semibold">Esc</kbd> close</span>
          
        </div>
      </div>
    </div>
  );
}
