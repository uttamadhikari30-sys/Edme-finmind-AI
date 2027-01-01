import Link from "next/link";

export default function EmptyState({
  title,
  body,
  cta,
}: {
  title: string;
  body?: string;
  cta?: { label: string; href: string };
}) {
  return (
    <div className="text-center py-12 px-6">
      <div className="font-serif text-[18px] font-semibold text-ink">{title}</div>
      {body && <p className="text-sm text-ink-muted mt-1.5 max-w-md mx-auto">{body}</p>}
      {cta && (
        <Link
          href={cta.href}
          className="inline-block mt-4 px-4 py-2 rounded-lg bg-navy text-white text-sm font-semibold hover:bg-navy-800 transition"
        >
          {cta.label}
        </Link>
      )}
    </div>
  );
}
