import { Card } from "@/components/ui/card";
import { monthLabel, uploadFrom } from "@/lib/dept-costs/model";

/** The actual of a year in which no month has ended yet. Its file can be prepared now; each month says from when it can be uploaded. */
export default function ActualAhead({ fy, holds }: { fy: string; /** What the template starts with. */ holds: string }) {
  const first = monthLabel(fy, 1), steps = [
    ["Download Template", `${holds} It has a column for every month, ${first} to ${monthLabel(fy, 12)}.`],
    ["Upload Actual", `Fill in a month once it has ended, then upload the file. ${first} can be uploaded from ${uploadFrom(fy, 1)}.`],
    ["Freeze the month", "MIS then shows it in the month-wise P&L of every vertical and in Cost Control. Mid Office and Support cost is shared by the Allocation Rules."],
  ];
  return (
    <Card>
      <div className="px-5 py-4">
        <h3 className="font-serif text-[18px] font-semibold text-ink">Actual {fy}</h3>
        <p className="mt-0.5 text-[12.5px] text-ink-subtle">No month of {fy} has ended yet. The template can be prepared now and is uploaded again every month.</p>
      </div>
      <ol className="grid gap-px border-y border-[var(--border-2)] bg-[var(--border-2)] lg:grid-cols-3">
        {steps.map(([name, text], i) => (
          <li key={name} className="flex gap-3.5 bg-card px-5 py-4">
            <span aria-hidden className="font-serif text-[26px] font-semibold leading-none text-navy">{i + 1}</span>
            <span className="min-w-0"><b className="block text-[14px] font-semibold text-ink">{name}</b><span className="mt-0.5 block text-[13px] leading-snug text-ink-muted">{text}</span></span>
          </li>
        ))}
      </ol>
      <ul aria-label={`When each month of ${fy} can be uploaded`} className="grid grid-cols-2 gap-px bg-[var(--border-2)] sm:grid-cols-3 lg:grid-cols-6">
        {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
          <li key={m} className="bg-card px-5 py-3"><span className="block text-[13.5px] font-semibold text-ink">{monthLabel(fy, m)}</span><span className="block text-[12.5px] text-ink-subtle">From {uploadFrom(fy, m)}</span></li>
        ))}
      </ul>
    </Card>
  );
}
