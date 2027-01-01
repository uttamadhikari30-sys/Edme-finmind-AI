"use client";

import Link from "next/link";

/** One page failing never takes the menu with it. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="fm-glass mx-auto mt-16 max-w-lg rounded-[10px] p-8 text-center">
      <h1 className="font-serif text-[21px] font-semibold text-ink">This page could not be loaded</h1>
      <p className="mt-2 text-[13.5px] text-ink-muted">Your data has not been affected. Please try again. If the issue persists, share the reference code below with your administrator.</p>
      {error.digest && <p className="mt-3 font-mono text-[12.5px] text-ink-subtle">Code {error.digest}</p>}
      <div className="mt-5 flex justify-center gap-2">
        <button type="button" onClick={reset} className="rounded-lg bg-navy px-4 py-2 text-[13px] font-semibold text-white">Try again</button>
        <Link href="/dashboard" className="rounded-lg border border-[var(--border)] px-4 py-2 text-[13px] font-semibold text-navy">Go to the dashboard</Link>
      </div>
    </div>
  );
}
