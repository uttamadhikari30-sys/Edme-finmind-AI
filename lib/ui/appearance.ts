"use client";

import { useSyncExternalStore } from "react";

/** Light, dark or system mode. There is one theme, Edme's. The inline script in
 *  app/layout.tsx applies the saved choice before the first paint. */
export type Mode = "light" | "dark" | "system";
type Look = { mode: Mode };

const START: Look = { mode: "dark" };
let look = START;
let loaded = false;
const listeners = new Set<() => void>();
const osDark = () => window.matchMedia("(prefers-color-scheme: dark)");
export const isDark = (l: Look) => l.mode === "dark" || (l.mode === "system" && typeof window !== "undefined" && osDark().matches);

function apply() {
  const el = document.documentElement;
  if (isDark(look)) el.setAttribute("data-mode", "dark");
  else el.removeAttribute("data-mode");
}

function subscribe(cb: () => void) {
  if (!loaded) {
    loaded = true;
    try {
      look = { mode: (localStorage.getItem("fm-mode") as Mode) || START.mode };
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
  } catch {}
  apply();
  listeners.forEach((f) => f());
}

export const useAppearance = () => useSyncExternalStore(subscribe, () => look, () => START);
