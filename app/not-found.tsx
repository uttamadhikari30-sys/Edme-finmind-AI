import Link from "next/link";

export default function NotFound() {
  return (
    <div className="grid min-h-screen place-items-center p-6">
      <div className="max-w-md text-center">
        <h1 className="font-serif text-[24px] font-bold text-navy">There is no page at this address</h1>
        <p className="mt-2 text-[14px] text-ink-muted">It may have moved. Everything is in the menu, or press Ctrl K to search.</p>
        <Link href="/dashboard" className="mt-5 inline-block rounded-lg bg-navy px-4 py-2 text-[13.5px] font-semibold text-white">Go to the dashboard</Link>
      </div>
    </div>
  );
}
