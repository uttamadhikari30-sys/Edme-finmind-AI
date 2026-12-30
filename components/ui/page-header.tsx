export default function PageHeader({
  title,
  subtitle,
  right,
}: {
  title: string;
  subtitle?: string;
  right?: React.ReactNode;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end gap-x-4 gap-y-3">
      <div className="min-w-[min(100%,260px)] flex-1">
        <h2 className="font-serif text-[27px] font-semibold text-ink leading-tight">{title}</h2>
        {subtitle && <p className="text-[13px] text-ink-subtle mt-0.5">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}
