/** The title of a page, what it shows beside it, and its controls at the right. On a narrow window they go under each other. */
export default function PageHeader({ title, subtitle, right }: { title: string; subtitle?: string; right?: React.ReactNode }) {
  return (
    <div className="mb-3.5 flex flex-wrap items-center gap-x-4 gap-y-2">
      <h2 className="font-serif text-[24px] font-semibold leading-tight text-ink">{title}</h2>
      <p className="min-w-[min(100%,300px)] flex-1 text-[13.5px] leading-snug text-ink-muted">{subtitle}</p>
      {right}
    </div>
  );
}
