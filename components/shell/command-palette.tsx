"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useOrg } from "@/components/shell/org-context";
import { createClient } from "@/lib/supabase/client";

/* ============================================================================
 * ⌘K Command Palette — instant global search & navigation across every page,
 * a drill-in to any business vertical, and quick actions (theme, sign out).
 * Open with ⌘K / Ctrl+K (or the header search button). Keyboard-driven.
 * ========================================================================== */

type Page = { label: string; href: string; group: string; kw?: string };

const PAGES: Page[] = [
  { label: "Dashboard", href: "/dashboard", group: "Overview", kw: "home kpi" },
  { label: "Market Opportunity", href: "/market-opportunity", group: "Intelligence", kw: "tam segments markets" },
  { label: "Go-to-Market Playbook", href: "/market-opportunity/playbook", group: "Intelligence", kw: "dealer specialty target market opportunity cost to hit distribution" },
  { label: "Product Lab", href: "/market-opportunity/product-lab", group: "Intelligence", kw: "viral world first products" },
  { label: "Insurance Market", href: "/insurance-market", group: "Intelligence", kw: "news irdai regulator global" },
  { label: "MIS & AOP Data Cuts", href: "/data-cuts", group: "Sales", kw: "new renewal lob geography branch premium brokerage reward yield rm ctc kpi reinsurance corporate retail intelligence what-if" },
  { label: "P&L Statement", href: "/pl", group: "MIS", kw: "pnl profit loss" },
  { label: "MoM P&L", href: "/mom", group: "MIS", kw: "month on month trend" },
  { label: "LE & Forecast", href: "/le-forecast", group: "MIS", kw: "latest estimate forecast" },
  { label: "Revenue Recon Bridge", href: "/revenue-recon-bridge", group: "MIS", kw: "reconciliation bridge" },
  { label: "Cost Bridge", href: "/cost-bridge", group: "MIS", kw: "reconciliation cost" },
  { label: "Reconciliation with FS", href: "/reconciliation-fs", group: "MIS", kw: "financial statements tie out" },
  { label: "MIS Deck (PPT)", href: "/mis-deck", group: "MIS", kw: "presentation slides deck" },
  { label: "Variance Analysis", href: "/variance", group: "Analytics", kw: "aop vs actual variance" },
  { label: "Vertical Performance", href: "/vertical", group: "Analytics", kw: "business unit scorecard" },
  { label: "Variable Pay (VPB)", href: "/vpb", group: "Analytics", kw: "incentive bonus payout" },
  { label: "Market to Target", href: "/market-to-target", group: "Analytics", kw: "attainment target gap" },
  { label: "AOP / Budget", href: "/aop-builder", group: "Planning", kw: "annual operating plan budget" },
  { label: "AOP Board", href: "/aop-board", group: "Planning", kw: "approval" },
  { label: "AOP Approvals", href: "/aop-approvals", group: "Planning", kw: "submit finance board approve reminder cycle pendency" },
  { label: "AOP Playbook", href: "/aop-playbook", group: "Planning", kw: "scenario simulator what-if drivers finance cfo" },
  { label: "AOP Cost (Finance)", href: "/aop-costs", group: "Planning", kw: "cost finance" },
  { label: "AOP Comparison", href: "/aop-comparison", group: "Planning", kw: "compare scenarios" },
  { label: "AOP P&L", href: "/aop-pl", group: "Planning", kw: "profit loss plan" },
  { label: "AOP Balance Sheet", href: "/aop-bs", group: "Planning", kw: "balance sheet" },
  { label: "AOP Cash Flow", href: "/aop-cfs", group: "Planning", kw: "cash flow cfs" },
  { label: "AOP Deck (Board) PPT", href: "/aop-board-pack", group: "Planning", kw: "board presentation" },
  { label: "Allocation Rules", href: "/allocation-rules", group: "Planning", kw: "cost allocation" },
  { label: "Ledger Upload", href: "/ledger-upload", group: "Finance Desk", kw: "import ledger" },
  { label: "Admin Expenses", href: "/admin-expenses", group: "Finance Desk", kw: "overheads" },
  { label: "Salary Cost", href: "/salary-costs", group: "Finance Desk", kw: "payroll headcount" },
  { label: "Adjustment Sheet", href: "/adjustments", group: "Finance Desk", kw: "journal adjustment" },
  { label: "User Roles", href: "/users", group: "Admin", kw: "members team permissions" },
  { label: "Business Vertical", href: "/business-units", group: "Admin", kw: "bu setup" },
  { label: "Settings", href: "/settings", group: "Admin", kw: "preferences org" },
];

// Business Heads only reach pages scoped to their own vertical (mirrors sidebar).
const BH_ALLOWED = new Set(["/dashboard", "/pl", "/mom", "/vertical", "/le-forecast", "/aop-builder"]);

const THEMES = [
  { id: "original", label: "Edme (Original)", swatch: "#1C3687" },
  { id: "emerald", label: "Emerald", swatch: "#047857" },
  { id: "purple", label: "Royal Purple", swatch: "#6d28d9" },
  { id: "slate", label: "Slate", swatch: "#334155" },
  { id: "teal", label: "Ocean Teal", swatch: "#0f766e" },
  { id: "crimson", label: "Crimson", swatch: "#9f1239" },
];

const GROUP_ORDER = ["Overview", "Intelligence", "MIS", "Analytics", "Planning", "Finance Desk", "Admin", "Verticals", "Actions"];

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
    const pages = PAGES.filter((p) => (isBH ? BH_ALLOWED.has(p.href) : true)).map<Item>((p) => ({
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
  }, [verticals, isBH]);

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
