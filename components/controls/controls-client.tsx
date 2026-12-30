"use client";

import { AlertTriangle, SearchCheck, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import Money from "@/components/ui/money";
import type { Alert, Severity } from "@/lib/controls/scan";

const SEV_META: Record<Severity, { label: string; dot: string; chip: string }> = {
  high: { label: "High", dot: "bg-edred", chip: "bg-edred/10 text-edred border-edred/30" },
  medium: { label: "Medium", dot: "bg-gold", chip: "bg-gold/15 text-gold border-gold/40" },
  low: { label: "Low", dot: "bg-navy/50", chip: "bg-navy-50 text-navy border-navy/20" },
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
            <div
              className={`w-12 h-12 rounded-xl flex items-center justify-center text-[22px] ${
                counts.high > 0 ? "bg-edred/10" : counts.medium > 0 ? "bg-gold/15" : "bg-edgreen/10"
              }`}
            >
              {counts.high > 0 ? <AlertTriangle className="h-6 w-6 text-edred" aria-hidden /> : counts.medium > 0 ? <SearchCheck className="h-6 w-6 text-gold" aria-hidden /> : <ShieldCheck className="h-6 w-6 text-edgreen" aria-hidden />}
            </div>
            <div>
              <div className="text-[15px] font-bold text-navy">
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
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setCat("")}
            className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold border transition ${
              cat === "" ? "bg-navy text-white border-navy" : "bg-card text-ink-muted border-[var(--border)] hover:border-navy/40"
            }`}
          >
            All categories
          </button>
          {categories.map(([c, n]) => (
            <button
              key={c}
              onClick={() => setCat(cat === c ? "" : c)}
              className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold border transition ${
                cat === c ? "bg-navy text-white border-navy" : "bg-card text-ink-muted border-[var(--border)] hover:border-navy/40"
              }`}
            >
              {c} <span className="opacity-60">({n})</span>
            </button>
          ))}
        </div>
      )}

      {/* Alert list */}
      <div className="space-y-2">
        {filtered.map((a) => {
          const m = SEV_META[a.severity];
          return (
            <Card key={a.id}>
              <CardBody className="py-3 flex items-start gap-3">
                <span className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${m.dot}`} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className={`pill border text-[11px] ${m.chip}`} style={{ fontWeight: 700 }}>{m.label}</span>
                    <span className="text-[11px] uppercase tracking-wider text-ink-subtle font-semibold">{a.category}</span>
                    {a.date && <span className="text-[11px] text-ink-subtle">· {a.date}</span>}
                    {a.ref && <span className="text-[11px] text-ink-subtle font-mono">· {a.ref}</span>}
                  </div>
                  <div className="text-[13.5px] font-semibold text-navy mt-0.5">{a.title}</div>
                  <div className="text-[12px] text-ink-muted mt-0.5">{a.detail}</div>
                </div>
                {a.amount != null && a.amount > 0 && (
                  <div className="text-right shrink-0">
                    <div className="text-[13px] font-mono font-bold text-navy"><Money v={a.amount} /></div>
                  </div>
                )}
              </CardBody>
            </Card>
          );
        })}
        {filtered.length === 0 && (
          <Card>
            <CardBody className="py-10 text-center text-ink-subtle text-[13px]">
              {alerts.length === 0 ? "No exceptions were identified in the ledger." : "No alerts match this filter."}
            </CardBody>
          </Card>
        )}
      </div>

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
      className={`px-3.5 py-2 rounded-xl border-2 text-center transition min-w-[72px] ${
        active ? "border-navy bg-navy-50" : "border-[var(--border)] bg-card hover:border-navy/40"
      }`}
    >
      <div className="flex items-center justify-center gap-1.5">
        <span className={`w-2 h-2 rounded-full ${m.dot}`} />
        <span className="text-[16px] font-bold text-navy">{n}</span>
      </div>
      <div className="text-[11px] uppercase tracking-wider text-ink-subtle mt-0.5">{label}</div>
    </button>
  );
}
