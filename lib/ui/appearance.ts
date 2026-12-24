"use client";

import { useSyncExternalStore } from "react";

/** Light, dark or system mode, and the accent colour. The inline script in
 *  app/layout.tsx applies the saved choice before the first paint. */
export const THEMES = [
  { id: "original", label: "Edme", swatch: "#1C3687" },
  { id: "emerald", label: "Emerald", swatch: "#047857" },
  { id: "purple", label: "Royal Purple", swatch: "#6d28d9" },
  { id: "slate", label: "Slate", swatch: "#334155" },
  { id: "teal", label: "Ocean Teal", swatch: "#0f766e" },
  { id: "crimson", label: "Crimson", swatch: "#9f1239" },
] as const;

export type Mode = "light" | "dark" | "system";
type Look = { theme: string; mode: Mode };

const START: Look = { theme: "original", mode: "dark" };
let look = START;
let loaded = false;
const listeners = new Set<() => void>();
const osDark = () => window.matchMedia("(prefers-color-scheme: dark)");
export const isDark = (l: Look) => l.mode === "dark" || (l.mode === "system" && typeof window !== "undefined" && osDark().matches);

function apply() {
  const el = document.documentElement;
  if (look.theme === "original") el.removeAttribute("data-theme");
  else el.setAttribute("data-theme", look.theme);
  if (isDark(look)) el.setAttribute("data-mode", "dark");
  else el.removeAttribute("data-mode");
}

function subscribe(cb: () => void) {
  if (!loaded) {
    loaded = true;
    try {
      look = { theme: localStorage.getItem("fm-theme") || START.theme, mode: (localStorage.getItem("fm-mode") as Mode) || START.mode };
    } catch {}
    apply();
    osDark().addEventListener("change", () => { if (look.mode === "system") { look = { ...look }; apply(); listeners.forEach((f) => f()); } });
  }
  listeners.add(cb);
  return () => void listeners.delete(cb);
}

export function setAppearance(next: Partial<Look>) {
  look = { ...look, ...next };
  try {
    localStorage.setItem("fm-theme", look.theme);
    localStorage.setItem("fm-mode", look.mode);
  } catch {}
  apply();
  listeners.forEach((f) => f());
}

export const useAppearance = () => useSyncExternalStore(subscribe, () => look, () => START);
