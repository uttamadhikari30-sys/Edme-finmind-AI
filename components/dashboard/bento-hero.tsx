"use client";

import { useCurrency, formatCurrencyLakhs } from "@/lib/currency";
import { useCountUp } from "@/lib/ui/use-count-up";
import SparkStream from "@/components/dashboard/spark-stream";
import MarginGauge from "@/components/dashboard/margin-gauge";

/**
 * Bento command-centre hero — a signature greeting + headline Revenue with a
 * draw-in spark-stream, paired with an animated EBITDA-margin gauge. Replaces
 * the old flat hero strip with a composed, custom-built look.
 */
export default function BentoHero({
  orgName,
  periodLabel,
  userName,
  jeCount,
  revenueInr,
  ebitdaInr,
  patInr,
  marginPct,
  revenueSeries,
}: {
  orgName: string;
  periodLabel: string;
  userName: string;
  jeCount: number;
  revenueInr: number;
  ebitdaInr: number;
  patInr: number;
  marginPct: number;
  revenueSeries: number[];
}) {
  const currency = useCurrency();
  const liveRev = useCountUp(revenueInr, 1100);
  const livePat = useCountUp(patInr, 1100);
  const liveEb = useCountUp(ebitdaInr, 1100);
  const greet = () => {
    const h = new Date(Date.now() + 5.5 * 3600e3).getUTCHours(); // India time on server and browser alike
    return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 mb-4 fm-stagger">
      {/* Hero */}
      <div
        className="lg:col-span-8 relative rounded-2xl overflow-hidden text-white shadow-card min-h-[228px]"
        style={{ background: "linear-gradient(135deg,#050d24 0%,#0c1e50 38%,#1C3687 72%,#2a4cc0 100%)" }}
      >
        {/* animated mesh + sheen */}
        <div
          className="absolute inset-0 opacity-50 pointer-events-none mesh-anim"
          style={{
            backgroundImage:
              "radial-gradient(circle at 88% 0%, rgba(237,27,47,0.5), transparent 38%), radial-gradient(circle at 2% 100%, rgba(200,149,42,0.42), transparent 48%), radial-gradient(circle at 55% 45%, rgba(124,58,237,0.22), transparent 52%)",
          }}
        />
        <div className="absolute inset-0 pointer-events-none opacity-[0.09]" style={{ backgroundImage: "radial-gradient(rgba(255,255,255,0.6) 1px, transparent 1px)", backgroundSize: "24px 24px" }} />
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/40 to-transparent" />

        <div className="relative z-10 px-7 pt-6 pb-2">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 text-[10px] font-bold tracking-wide text-white/75 backdrop-blur-sm">
              <span className="w-1.5 h-1.5 rounded-full bg-[#00d4a8]" style={{ animation: "blink 1.6s infinite" }} />
              LIVE
            </span>
            <span className="text-[11px] uppercase tracking-[2px] text-white/45 font-bold">FINMIND AI · {periodLabel}</span>
          </div>
          <h1 className="mt-2.5 font-serif text-[30px] md:text-[34px] font-semibold leading-[1.05] tracking-[-0.01em]">
            {greet()}, <span style={{ color: "#FFD580" }}>{userName.split(" ")[0]}</span>
          </h1>

          <div className="mt-4 flex items-end gap-7 flex-wrap">
            <div>
              <div className="text-[10px] uppercase tracking-[1.5px] font-bold text-white/50">Revenue</div>
              <div className="font-mono text-[40px] md:text-[46px] font-bold leading-none tabular mt-2.5" style={{ color: "#FFD580" }}>
                {formatCurrencyLakhs(liveRev, currency)}
              </div>
            </div>
            <div className="pb-1">
              <div className="text-[10px] uppercase tracking-[1.5px] font-bold text-white/50">EBITDA</div>
              <div className="font-mono text-[22px] font-bold leading-none tabular mt-1" style={{ color: ebitdaInr >= 0 ? "#00d4a8" : "#ff8b95" }}>
                {formatCurrencyLakhs(liveEb, currency)}
              </div>
            </div>
            <div className="pb-1">
              <div className="text-[10px] uppercase tracking-[1.5px] font-bold text-white/50">PAT (est.)</div>
              <div className="font-mono text-[22px] font-bold leading-none tabular mt-1" style={{ color: patInr >= 0 ? "#ffffff" : "#ff8b95" }}>
                {formatCurrencyLakhs(livePat, currency)}
              </div>
            </div>
          </div>
        </div>

        {/* Spark-stream pinned to the bottom edge */}
        <div className="absolute inset-x-0 bottom-0 h-[56px] opacity-90">
          <SparkStream data={revenueSeries} color="#FFD580" height={56} />
        </div>
      </div>

      {/* Margin gauge */}
      <div className="lg:col-span-4 fm-glass fm-glass-hover rounded-2xl p-4 flex flex-col items-center justify-center">
        <MarginGauge value={marginPct} target={20} />
        <p className="text-[10.5px] text-ink-subtle text-center mt-1 leading-snug">
          {jeCount} posted entries · {orgName.split(" ")[0]} live book
        </p>
      </div>
    </div>
  );
}
