import PageHeader from "@/components/ui/page-header";
import { Card, CardBody } from "@/components/ui/card";

export default function ModulePlaceholder({
  title,
  subtitle,
  points,
}: {
  title: string;
  subtitle: string;
  points: string[];
}) {
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} />
      <Card>
        <CardBody className="py-8">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-gold/30 bg-gold/10 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-gold">
              <span className="w-1.5 h-1.5 rounded-full bg-gold" /> In development
            </div>
            <p className="mt-4 text-[13.5px] text-ink-muted leading-relaxed">
              This module is set up in the navigation and will be built out next. It will cover:
            </p>
            <ul className="mt-3 space-y-2">
              {points.map((p) => (
                <li key={p} className="flex items-start gap-2.5 text-[13px] text-ink">
                  <span className="mt-[3px] w-1.5 h-1.5 rounded-full bg-navy flex-shrink-0" />
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </div>
        </CardBody>
      </Card>
    </>
  );
}
