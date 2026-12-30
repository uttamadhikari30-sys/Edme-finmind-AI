"use client";

import { useEffect, useId, useSyncExternalStore } from "react";
import { ask } from "@/lib/ui/ask";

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

/** True when nothing is unsaved, or when the person agrees to lose it. */
export async function okToLeave(): Promise<boolean> {
  if (!open.size) return true;
  if (!(await askToLeave())) return false;
  open.clear(); tell();
  return true;
}
export const askToLeave = async () => !!(await ask({ title: "Leave without saving?", text: "Your changes on this page have not been saved. They will be lost if you leave now.", action: "Leave without saving", danger: true }));
