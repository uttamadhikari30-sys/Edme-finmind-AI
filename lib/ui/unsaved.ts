"use client";

import { useEffect, useId, useSyncExternalStore } from "react";

/** Forms on screen that hold changes nobody has saved yet. */
const open = new Set<string>();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((f) => f());

/** Say whether this form has unsaved changes. Leaving the page then asks first. */
export function useUnsaved(dirty: boolean) {
  const id = useId();
  useEffect(() => {
    if (dirty) open.add(id);
    else open.delete(id);
    tell();
    return () => { open.delete(id); tell(); };
  }, [id, dirty]);
}

export const useAnyUnsaved = () =>
  useSyncExternalStore((cb) => { listeners.add(cb); return () => void listeners.delete(cb); }, () => open.size > 0, () => false);

export const okToLeave = () => open.size === 0 || window.confirm("You have changes that are not saved. Leave without saving them?");
