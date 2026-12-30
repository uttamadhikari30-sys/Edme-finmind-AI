"use client";

import type { Insight } from "@/lib/ai/guidance";
import { ASSISTANT } from "@/lib/ui/assistant";
import { AlertTriangle, BarChart3, RefreshCw, ShieldCheck, Target, TrendingUp, Wallet, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type Source = "claude" | "guidance";

export default function AIInsightsCard({
  page,
  context,
  title = `${ASSISTANT} insights`,
  density = "compact",
}: {
  page: string;
  context: Record<string, any>;
  title?: string;
  density?: "compact" | "wide";
}) {
  const [insights, setInsights] = useState<Insight[] | null>(null);
  const [source, setSource] = useState<Source | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const latest = useRef(0);
  async function load() {
    const mine = ++latest.current; // a slow answer for the old page never replaces the new one
    setLoading(true);
    setErr(null);
    try {
      const res = await fetch("/api/ai/insights", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ page, context }),
      });
      const data = await res.json();
      if (mine !== latest.current) return;
      if (!res.ok) return setErr(data.error ?? "The insights could not be loaded. Please try again.");
      setInsights(data.insights ?? []);
      setSource(data.source ?? "guidance");
    } catch {
      if (mine === latest.current) setErr("The insights could not be loaded. Please check your connection and try again.");
    } finally {
      if (mine === latest.current) setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, JSON.stringify(context)]);

  return (
    <div className="bg-card rounded-[14px] border border-[var(--border)] shadow-soft overflow-hidden">
      <div className="px-5 py-3.5 flex items-center gap-2.5 border-b border-[var(--border-2)] bg-gradient-to-r from-edpurple-50/60 to-card">
        <span className="font-serif text-[15.5px] font-bold text-navy flex-1">{title}</span>
        <span className="pill pill-purple">AI</span>
        {source === "claude" && <span className="pill pill-green">Live</span>}
        {source && source !== "claude" && <span className="pill pill-gold">General guidance</span>}
        <button type="button" onClick={load} title="Refresh the insights" aria-label="Refresh the insights" className="rounded p-1 text-navy hover:bg-navy/[0.08] disabled:opacity-60" disabled={loading}>
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} aria-hidden />
        </button>
      </div>
      <div className="p-4">
        {loading && !insights && (
          <div className="text-[12px] text-ink-subtle italic">Analysing the figures…</div>
        )}
        {err && (
          <div className="text-[11.5px] font-medium text-edred bg-edred-50 border border-edred/20 rounded-lg px-3 py-2">
            {err}
          </div>
        )}
        {insights && insights.length > 0 && (
          <div className={density === "wide" ? "grid grid-cols-1 md:grid-cols-2 gap-2.5" : "space-y-2.5"}>
            {insights.map((i, idx) => (
              <Pill key={idx} insight={i} />
            ))}
          </div>
        )}
        {!loading && !err && (!insights || insights.length === 0) && (
          <div className="text-[12px] text-ink-subtle italic">No insights are available for this data.</div>
        )}
      </div>
    </div>
  );
}

const ICONS: Record<string, LucideIcon> = { good: TrendingUp, warn: AlertTriangle, info: BarChart3, opportunity: Target, protective: ShieldCheck, cash: Wallet };

function Pill({ insight }: { insight: Insight }) {
  const toneStyles: Record<string, { bg: string; border: string; text: string }> = {
    good:         { bg: "bg-edgreen-50/50", border: "border-edgreen/25", text: "text-edgreen" },
    warn:         { bg: "bg-edred-50/50",   border: "border-edred/25",   text: "text-edred" },
    info:         { bg: "bg-navy-50/40",    border: "border-navy/15",    text: "text-navy" },
    opportunity:  { bg: "bg-gold-50/60",    border: "border-gold/25",    text: "text-gold" },
    protective:   { bg: "bg-edpurple-50/50",border: "border-edpurple/25",text: "text-edpurple" },
    cash:         { bg: "bg-edteal-50/50",  border: "border-edteal/25",  text: "text-edteal" },
  };
  const s = toneStyles[insight.tone] ?? toneStyles.info!;
  const Icon = ICONS[insight.tone] ?? BarChart3;
  return (
    <div className={`rounded-xl border p-3 ${s.bg} ${s.border}`}>
      <div className="flex items-start gap-2">
        <Icon className={`mt-0.5 h-4 w-4 flex-shrink-0 ${s.text}`} aria-hidden />
        <div className="flex-1 min-w-0">
          <div className={`text-[11.5px] font-bold uppercase tracking-wider ${s.text}`}>
            {insight.title}
          </div>
          <div className="text-[12px] text-ink-muted mt-1 leading-relaxed">{insight.body}</div>
        </div>
      </div>
    </div>
  );
}
