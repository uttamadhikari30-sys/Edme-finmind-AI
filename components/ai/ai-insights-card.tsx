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
  lead,
}: {
  page: string;
  context: Record<string, any>;
  title?: string;
  density?: "compact" | "wide";
  /** Advice worked out from the page's own figures. It stands first, and the AI service adds to it when it is available. */
  lead?: React.ReactNode;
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
    // What was said about the figures shown before does not stand under the new ones.
    setInsights(null); setSource(null);
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, JSON.stringify(context)]);

  return (
    <div className="fm-glass overflow-hidden rounded-[10px]">
      <div className="px-5 py-3.5 flex items-center gap-2.5 border-b border-[var(--border-2)]">
        <span className="font-serif text-[17px] font-semibold text-ink flex-1">{title}</span>
        {source === "claude" && <span className="pill pill-green">Live</span>}
        {lead ? <span className="text-[12.5px] text-ink-subtle">From your own figures</span> : source && source !== "claude" && <span className="pill pill-plain">General guidance</span>}
        <button type="button" onClick={load} title="Refresh the insights" aria-label="Refresh the insights" className="rounded p-1 text-navy hover:bg-navy/[0.08] disabled:opacity-60" disabled={loading}>
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} aria-hidden />
        </button>
      </div>
      {lead}
      <div className={cn("p-5", lead && (source === "claude" && insights?.length ? "border-t border-[var(--border-2)]" : "hidden"))}>
        {loading && !insights && (
          <div className="text-[12.5px] text-ink-subtle italic">Analysing the figures…</div>
        )}
        {err && (
          <div className="text-[12px] font-medium text-edred bg-edred-50 border border-edred/20 rounded-lg px-3 py-2">
            {err}
          </div>
        )}
        {insights && insights.length > 0 && (
          <div className={density === "wide" ? "grid grid-cols-1 gap-x-10 gap-y-4 md:grid-cols-2" : "space-y-4"}>
            {insights.map((i, idx) => (
              <Point key={idx} insight={i} />
            ))}
          </div>
        )}
        {!loading && !err && (!insights || insights.length === 0) && (
          <div className="text-[12.5px] text-ink-subtle italic">No insights are available for this data.</div>
        )}
      </div>
    </div>
  );
}

const ICONS: Record<string, LucideIcon> = { good: TrendingUp, warn: AlertTriangle, info: BarChart3, opportunity: Target, protective: ShieldCheck, cash: Wallet };

const TONE: Record<string, string> = { good: "text-edgreen", warn: "text-edred" }; // the others say nothing of better or worse

function Point({ insight }: { insight: Insight }) {
  const Icon = ICONS[insight.tone] ?? BarChart3;
  return (
    <div className="flex items-start gap-3">
      <Icon className={cn("mt-0.5 h-4 w-4 flex-shrink-0", TONE[insight.tone] ?? "text-navy")} aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] font-semibold text-ink">{insight.title}</p>
        <p className="mt-0.5 text-[13px] leading-relaxed text-ink-muted">{insight.body}</p>
      </div>
    </div>
  );
}
