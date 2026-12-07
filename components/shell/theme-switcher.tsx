"use client";

import { useEffect, useState } from "react";

/* ============================================================================
 * Appearance panel — Light / Dark / System mode + 6 brand accent themes.
 * Mode drives data-mode="dark" on <html>; accent drives data-theme. Both
 * persist to localStorage (fm-mode / fm-theme) and are applied pre-paint by
 * the inline script in app/layout.tsx so there is no flash on reload.
 * ========================================================================== */

const THEMES = [
  { id: "original", label: "Edme (Original)", swatch: "#1C3687" },
  { id: "emerald", label: "Emerald", swatch: "#047857" },
  { id: "purple", label: "Royal Purple", swatch: "#6d28d9" },
  { id: "slate", label: "Slate", swatch: "#334155" },
  { id: "teal", label: "Ocean Teal", swatch: "#0f766e" },
  { id: "crimson", label: "Crimson", swatch: "#9f1239" },
];

type Mode = "light" | "dark" | "system";
const MODES: { id: Mode; label: string; icon: string }[] = [
  { id: "light", label: "Light", icon: "☀️" },
  { id: "dark", label: "Dark", icon: "🌙" },
  { id: "system", label: "System", icon: "🖥️" },
];

function applyTheme(id: string) {
  if (typeof document === "undefined") return;
  if (id === "original") document.documentElement.removeAttribute("data-theme");
  else document.documentElement.setAttribute("data-theme", id);
}

function resolveMode(mode: Mode): "light" | "dark" {
  if (mode === "system") {
    return typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }
  return mode;
}

function applyMode(mode: Mode) {
  if (typeof document === "undefined") return;
  const effective = resolveMode(mode);
  if (effective === "dark") document.documentElement.setAttribute("data-mode", "dark");
  else document.documentElement.removeAttribute("data-mode");
}

export default function ThemeSwitcher() {
  const [theme, setTheme] = useState("original");
  const [mode, setMode] = useState<Mode>("light");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const savedTheme =
      (typeof localStorage !== "undefined" && localStorage.getItem("fm-theme")) || "original";
    const savedMode =
      ((typeof localStorage !== "undefined" && localStorage.getItem("fm-mode")) as Mode) || "light";
    setTheme(savedTheme);
    setMode(savedMode);
    applyTheme(savedTheme);
    applyMode(savedMode);
  }, []);

  // Follow OS changes live while in System mode.
  useEffect(() => {
    if (mode !== "system" || typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => applyMode("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [mode]);

  function chooseTheme(id: string) {
    setTheme(id);
    try {
      localStorage.setItem("fm-theme", id);
    } catch {}
    applyTheme(id);
  }

  function chooseMode(m: Mode) {
    setMode(m);
    try {
      localStorage.setItem("fm-mode", m);
    } catch {}
    applyMode(m);
  }

  const current = THEMES.find((t) => t.id === theme) ?? THEMES[0];
  const isDark = resolveMode(mode) === "dark";

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        title="Appearance"
        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-bg-alt text-ink-muted text-[11.5px] font-semibold hover:border-navy hover:text-navy transition"
      >
        <span className="text-[13px] leading-none">{isDark ? "🌙" : "☀️"}</span>
        <span className="w-3 h-3 rounded-full border border-black/10" style={{ background: current.swatch }} />
        <span className="hidden md:inline">Appearance</span>
      </button>

      {open && (
        <>
          <div className="fixed inset-0 z-[95]" onClick={() => setOpen(false)} />
          <div className="absolute right-0 mt-1 w-60 rounded-xl border border-[var(--border)] bg-card shadow-card z-[96] p-2">
            {/* Mode segmented control */}
            <div className="px-1.5 pt-1 pb-1.5 text-[9.5px] uppercase tracking-[1.5px] font-bold text-ink-subtle">
              Mode
            </div>
            <div className="grid grid-cols-3 gap-1 p-0.5 rounded-lg bg-bg-alt mb-2">
              {MODES.map((m) => (
                <button
                  key={m.id}
                  onClick={() => chooseMode(m.id)}
                  className={`flex flex-col items-center gap-0.5 py-1.5 rounded-md text-[10.5px] font-semibold transition ${
                    mode === m.id
                      ? "bg-card text-navy shadow-soft"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  <span className="text-[14px] leading-none">{m.icon}</span>
                  {m.label}
                </button>
              ))}
            </div>

            {/* Accent swatches */}
            <div className="px-1.5 pt-1 pb-1.5 text-[9.5px] uppercase tracking-[1.5px] font-bold text-ink-subtle">
              Accent
            </div>
            <div className="grid grid-cols-2 gap-1">
              {THEMES.map((t) => (
                <button
                  key={t.id}
                  onClick={() => chooseTheme(t.id)}
                  className={`flex items-center gap-2 px-2 py-1.5 rounded-lg text-[11.5px] text-left transition border ${
                    t.id === theme
                      ? "border-navy/40 bg-navy/[0.06] text-navy font-bold"
                      : "border-transparent text-ink-muted hover:bg-bg-alt"
                  }`}
                >
                  <span
                    className="w-4 h-4 rounded-full border border-black/10 flex-shrink-0"
                    style={{ background: t.swatch }}
                  />
                  <span className="truncate">{t.label.replace(" (Original)", "")}</span>
                  {t.id === theme && <span className="ml-auto text-navy text-[11px]">✓</span>}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
