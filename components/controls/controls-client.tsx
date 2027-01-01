"use client";

import { AlertTriangle, SearchCheck, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import Choice from "@/components/ui/choice";
import Money from "@/components/ui/money";
import type { Alert, Severity } from "@/lib/controls/scan";
import { dayLabel } from "@/lib/dept-costs/timeline";

const SEV_META: Record<Severity, { label: string; dot: string; pill: string }> = {
  high: { label: "High", dot: "bg-edred", pill: "pill-red" },
  medium: { label: "Medium", dot: "bg-gold", pill: "pill-gold" },
  low: { label: "Low", dot: "bg-navy/50", pill: "pill-navy" },
};

export default function ControlsClient({
  alerts,
  stats,
  linesScanned,
}: {
  alerts: Alert[];
  stats: { scanned: number; byCat: Record<string, number> };
  linesScanned: number;
}) {
  const [sev, setSev] = useState<Severity | "all">("all");
  const [cat, setCat] = useState<string>("");

  const counts = useMemo(() => {
    const c: Record<Severity, number> = { high: 0, medium: 0, low: 0 };
    alerts.forEach((a) => (c[a.severity] += 1));
    return c;
  }, [alerts]);

  const categories = useMemo(() => Object.entries(stats.byCat).sort((a, b) => b[1] - a[1]), [stats.byCat]);

  const filtered = alerts.filter((a) => (sev === "all" || a.severity === sev) && (!cat || a.category === cat));

  return (
    <div className="space-y-4">
      {/* Health banner */}
      <Card>
        <CardBody className="py-4 flex items-center gap-5 flex-wrap">
          <div className="flex items-center gap-3">
            <div>
              {counts.high > 0 ? <AlertTriangle className="h-6 w-6 text-edred" aria-hidden /> : counts.medium > 0 ? <SearchCheck className="h-6 w-6 text-gold" aria-hidden /> : <ShieldCheck className="h-6 w-6 text-edgreen" aria-hidden />}
            </div>
            <div>
              <div className="text-[15px] font-semibold text-ink">
                {alerts.length === 0
                  ? "No control exceptions"
                  : `${alerts.length} control alert${alerts.length === 1 ? "" : "s"}`}
              </div>
              <div className="text-[11.5px] text-ink-subtle">
                Scanned {stats.scanned.toLocaleString()} entries · {linesScanned.toLocaleString()} posted lines
              </div>
            </div>
          </div>
          <div className="flex-1" />
          <div className="flex gap-2">
            <SevStat label="High" n={counts.high} sev="high" active={sev === "high"} onClick={() => setSev(sev === "high" ? "all" : "high")} />
            <SevStat label="Medium" n={counts.medium} sev="medium" active={sev === "medium"} onClick={() => setSev(sev === "medium" ? "all" : "medium")} />
            <SevStat label="Low" n={counts.low} sev="low" active={sev === "low"} onClick={() => setSev(sev === "low" ? "all" : "low")} />
          </div>
        </CardBody>
      </Card>

      {/* Category filter chips */}
      {categories.length > 0 && (
        <Choice label="Category" value={cat} options={[{ id: "", label: "All categories" }, ...categories.map(([c, n]) => ({ id: c, label: `${c} (${n})` }))]} onChange={(c) => setCat(c)} />
      )}

      {/* Alert list */}
      <Card>
        <ul className="divide-y divide-[var(--border-2)]">
          {filtered.map((a) => (
            <li key={a.id} className="flex items-start gap-3 px-5 py-3.5">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-subtle">
                  <span className={`pill ${SEV_META[a.severity].pill}`}>{SEV_META[a.severity].label}</span>
                  <span className="text-ink-muted">{a.category}</span>
                  {a.date && <span>· {dayLabel(a.date)}</span>}
                  {a.ref && <span className="font-mono">· {a.ref}</span>}
                </div>
                <div className="mt-1 text-[13.5px] font-semibold text-ink">{a.title}</div>
                <div className="mt-0.5 text-[12.5px] text-ink-muted">{a.detail}</div>
              </div>
              {a.amount != null && a.amount > 0 && <div className="shrink-0 font-mono text-[13px] font-semibold text-ink"><Money v={a.amount} /></div>}
            </li>
          ))}
          {filtered.length === 0 && (
            <li className="px-5 py-10 text-center text-[13px] text-ink-subtle">{alerts.length === 0 ? "No exceptions were identified in the ledger." : "No alerts match this filter."}</li>
          )}
        </ul>
      </Card>

      <div className="text-[11px] text-ink-subtle italic px-2">
        Rules: unbalanced entries, negative amounts, possible duplicates, outlier amounts (&gt;3× account average), pending postings,
        unallocated-to-vertical and future-dated postings. All checks run on posted data; this is a detective control and does not prevent posting.
      </div>
    </div>
  );
}

function SevStat({ label, n, sev, active, onClick }: { label: string; n: number; sev: Severity; active: boolean; onClick: () => void }) {
  const m = SEV_META[sev];
  return (
    <button
      onClick={onClick}
      className={`px-3.5 py-2 rounded-lg border text-center transition min-w-[72px] ${
        active ? "border-navy bg-navy-50/50" : "border-[var(--border)] bg-card hover:border-navy/40"
      }`}
    >
      <div className="flex items-center justify-center gap-1.5">
        <span className={`w-2 h-2 rounded-full ${m.dot}`} />
        <span className="text-[16px] font-semibold text-ink">{n}</span>
      </div>
      <div className="mt-0.5 text-[12px] text-ink-muted">{label}</div>
    </button>
  );
}
