"use client";

import { useSyncExternalStore } from "react";

/** The pages this person pinned and the ones they opened last, kept in this browser. */
type Mine = { pins: string[]; recent: string[] };
const START: Mine = { pins: [], recent: [] };
let mine = START;
let loaded = false;
const listeners = new Set<() => void>();
const list = (k: string): string[] => {
  try {
    const v = JSON.parse(localStorage.getItem(k) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
};
function load() {
  if (loaded) return;
  loaded = true;
  mine = { pins: list("fm_pins"), recent: list("fm_recent") };
}
function save(next: Mine) {
  mine = next;
  try {
    localStorage.setItem("fm_pins", JSON.stringify(mine.pins));
    localStorage.setItem("fm_recent", JSON.stringify(mine.recent));
  } catch {}
  listeners.forEach((f) => f());
}

export const useMyPages = () =>
  useSyncExternalStore(
    (cb) => { load(); listeners.add(cb); return () => void listeners.delete(cb); },
    () => mine,
    () => START
  );
export function togglePin(href: string) {
  load();
  save({ ...mine, pins: mine.pins.includes(href) ? mine.pins.filter((p) => p !== href) : [...mine.pins, href].slice(-8) });
}
export function visited(href: string) {
  load();
  if (mine.recent[0] !== href) save({ ...mine, recent: [href, ...mine.recent.filter((p) => p !== href)].slice(0, 6) });
}
