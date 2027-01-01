/** Shown the moment a page is opened, while its figures are being read. */
export default function Loading() {
  const box = "animate-pulse rounded-[10px] bg-[rgb(var(--surface-rgb)/0.7)] border border-[var(--border)]";
  return (
    <div role="status" aria-label="Loading">
      <div className="mb-5 h-7 w-56 animate-pulse rounded-lg bg-[rgb(var(--surface-rgb)/0.8)]" />
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className={`${box} h-[88px]`} />)}</div>
      <div className={`${box} h-[420px]`} />
    </div>
  );
}
