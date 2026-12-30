"use client";

/** One question box for the whole app, in its own look instead of the browser's.
 *  `await ask({...})` gives the person's answer; `await tell("...")` only informs. */
export type Question = {
  title: string; text?: string;
  /** The button that goes ahead. */ action?: string;
  /** Deletes or takes something back: the button is red. */ danger?: boolean;
  /** A line to write with the answer. */ note?: { label: string; required?: boolean };
  /** Nothing to choose: one button. */ plain?: boolean;
};
type Open = Question & { id: number; done: (a: { note: string } | null) => void };

let open: Open | null = null, last = 0;
const listeners = new Set<() => void>();
const show = (q: Open | null) => { open = q; listeners.forEach((f) => f()); };

export const watchQuestion = (f: () => void) => { listeners.add(f); return () => void listeners.delete(f); };
export const openQuestion = () => open;

/** null when the person cancels. */
export function ask(q: Question): Promise<{ note: string } | null> {
  open?.done(null);
  return new Promise((resolve) => show({ ...q, id: ++last, done: (a) => { show(null); resolve(a); } }));
}
export const tell = (title: string, text?: string) => ask({ title, text, plain: true }).then(() => undefined);
