"use client";

import { useState } from "react";
import { Card, CardBody } from "@/components/ui/card";
import type { BriefSection } from "@/lib/ai/board-brief";

const TONE: Record<string, string> = {
  good: "border-l-edgreen",
  watch: "border-l-gold",
  neutral: "border-l-navy/40",
};

export default function CfoCopilotClient({
  brief,
  figures,
}: {
  brief: { headline: string; sections: BriefSection[] };
  figures: { ytdRevenue: number; ytdAOP: number; ytdNet: number; ytdMargin: number; periodLabel: string };
}) {
  const [aiText, setAiText] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const L = (v: number) => `₹${(v / 1e5).toFixed(0)} L`;

  async function polish() {
    setLoading(true);
    setNote(null);
    try {
      const res = await fetch("/api/cfo-brief", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ headline: brief.headline, sections: brief.sections }),
      });
      const data = await res.json();
      if (data.text) {
        setAiText(data.text);
      } else {
        setNote(
          data.fallback
            ? "AI polish is unavailable (no Anthropic API key configured here) — showing the generated commentary below."
            : data.error ?? "Could not generate AI version."
        );
      }
    } catch (e: any) {
      setNote(e?.message ?? "Network error");
    } finally {
      setLoading(false);
    }
  }

  function copyAll() {
    const text = aiText ?? [brief.headline, ...brief.sections.map((s) => `${s.heading}\n${s.body}`)].join("\n\n");
    navigator.clipboard?.writeText(text);
    setNote("Copied to clipboard.");
    setTimeout(() => setNote(null), 2500);
  }

  return (
    <div className="space-y-4">
      {/* Figure strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Stat label="YTD Revenue" value={L(figures.ytdRevenue)} />
        <Stat label="YTD vs AOP" value={figures.ytdAOP > 0 ? `${(((figures.ytdRevenue - figures.ytdAOP) / figures.ytdAOP) * 100).toFixed(1)}%` : "—"} />
        <Stat label="Operating Profit" value={L(figures.ytdNet)} />
        <Stat label="Operating Margin" value={`${figures.ytdMargin.toFixed(1)}%`} />
      </div>

      {/* Action bar */}
      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={polish}
          disabled={loading}
          className="px-4 py-2 rounded-lg bg-navy text-white text-[12.5px] font-semibold hover:bg-navy/90 disabled:opacity-60"
        >
          {loading ? "Writing…" : "✨ Polish with AI"}
        </button>
        <button
          onClick={copyAll}
          className="px-4 py-2 rounded-lg border border-[var(--border)] bg-card text-ink-muted text-[12.5px] font-semibold hover:border-navy/40"
        >
          Copy commentary
        </button>
        {aiText && (
          <button
            onClick={() => setAiText(null)}
            className="px-3 py-2 rounded-lg text-ink-subtle text-[12px] hover:text-navy"
          >
            Show generated version
          </button>
        )}
        {note && <span className="text-[11.5px] text-ink-subtle italic">{note}</span>}
      </div>

      {/* Commentary */}
      {aiText ? (
        <Card>
          <CardBody className="py-5">
            <div className="flex items-center gap-2 mb-3">
              <span className="pill bg-navy text-white text-[10px]" style={{ fontWeight: 700 }}>AI-polished</span>
              <span className="text-[10.5px] text-ink-subtle">Claude · grounded strictly on the figures above</span>
            </div>
            <div className="prose-brief whitespace-pre-wrap text-[13.5px] leading-relaxed text-ink">
              {aiText}
            </div>
          </CardBody>
        </Card>
      ) : (
        <Card>
          <CardBody className="py-5">
            <div className="flex items-center gap-2 mb-3">
              <span className="pill bg-edgreen/15 text-edgreen border border-edgreen/30 text-[10px]" style={{ fontWeight: 700 }}>Auto-generated</span>
              <span className="text-[10.5px] text-ink-subtle">Deterministic — from this period's ledger</span>
            </div>
            <p className="text-[15px] font-serif font-semibold text-navy leading-snug mb-4">{brief.headline}</p>
            <div className="space-y-3">
              {brief.sections.map((s, i) => (
                <div key={i} className={`border-l-[3px] pl-3 ${TONE[s.tone ?? "neutral"]}`}>
                  <div className="text-[12px] uppercase tracking-wider text-ink-subtle font-semibold mb-0.5">{s.heading}</div>
                  <div className="text-[13.5px] text-ink leading-relaxed">{s.body}</div>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}

      <div className="text-[10.5px] text-ink-subtle italic px-2">
        Commentary is generated from posted actuals vs the latest AOP for {figures.periodLabel || "the current period"}. The AI
        polish rewrites the same facts for tone — it never introduces new numbers. Always review before circulating to the board.
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card>
      <CardBody className="py-3">
        <div className="text-[10.5px] uppercase tracking-wider text-ink-subtle font-semibold">{label}</div>
        <div className="text-[20px] font-bold text-navy font-mono mt-0.5">{value}</div>
      </CardBody>
    </Card>
  );
}
