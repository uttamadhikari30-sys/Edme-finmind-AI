"use client";

import { useSyncExternalStore } from "react";

/** The theme and light, dark or system mode, saved on this device. The inline script
 *  in app/layout.tsx applies the saved choice before the first paint. Colours: app/themes.css. */
export const THEMES = [
  { id: "edme", label: "Edme" },
  { id: "emerald", label: "Emerald Reserve" },
  { id: "plum", label: "Imperial Plum" },
  { id: "platinum", label: "Platinum" },
  { id: "pacific", label: "Pacific" },
  { id: "bronze", label: "Heritage Bronze" },
] as const;
export type ThemeId = (typeof THEMES)[number]["id"];
const theme = (v: unknown): ThemeId => THEMES.find((t) => t.id === v)?.id ?? "edme";
export type Mode = "light" | "dark" | "system";
type Look = { mode: Mode; theme: ThemeId };

const START: Look = { mode: "dark", theme: "edme" };
let look = START;
let loaded = false;
const listeners = new Set<() => void>();
const osDark = () => window.matchMedia("(prefers-color-scheme: dark)");
export const isDark = (l: Look) => l.mode === "dark" || (l.mode === "system" && typeof window !== "undefined" && osDark().matches);

function apply() {
  const el = document.documentElement;
  if (isDark(look)) el.setAttribute("data-mode", "dark");
  else el.removeAttribute("data-mode");
  if (look.theme === "edme") el.removeAttribute("data-theme");
  else el.setAttribute("data-theme", look.theme);
}

function subscribe(cb: () => void) {
  if (!loaded) {
    loaded = true;
    try {
      look = { mode: (localStorage.getItem("fm-mode") as Mode) || START.mode, theme: theme(localStorage.getItem("fm-theme")) };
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
    localStorage.setItem("fm-mode", look.mode);
    localStorage.setItem("fm-theme", look.theme);
  } catch {}
  apply();
  listeners.forEach((f) => f());
}

export const useAppearance = () => useSyncExternalStore(subscribe, () => look, () => START);
