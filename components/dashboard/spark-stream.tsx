"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Revenue spark-stream — a gradient area sparkline that draws in on mount.
 * Theme-aware stroke; used inside the bento hero behind the headline number.
 */
export default function SparkStream({ data, color = "#FFD580", height = 56 }: { data: number[]; color?: string; height?: number }) {
  const [p, setP] = useState(0);
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const reduce = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) { setP(1); return; }
    let raf = 0;
    const t0 = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - t0) / 900);
      setP(1 - Math.pow(1 - t, 3));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const W = 320;
  const H = height;
  const vals = data.length ? data : [0, 0];
  const min = Math.min(...vals);
  const max = Math.max(...vals, min + 1);
  const n = vals.length;
  const x = (i: number) => (n <= 1 ? 0 : (i / (n - 1)) * W);
  const y = (v: number) => H - 6 - ((v - min) / (max - min || 1)) * (H - 12);
  const pts = vals.map((v, i) => [x(i), y(v)] as const);
  const line = pts.map((pt, i) => `${i === 0 ? "M" : "L"}${pt[0].toFixed(1)},${pt[1].toFixed(1)}`).join(" ");
  const area = `${line} L ${W},${H} L 0,${H} Z`;
  // Reveal via a clip width driven by p
  const clipW = W * p;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="w-full" style={{ height }} aria-hidden>
      <defs>
        <linearGradient id="sparkFill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
        <clipPath id="sparkClip"><rect x="0" y="0" width={clipW} height={H} /></clipPath>
      </defs>
      <g clipPath="url(#sparkClip)">
        <path d={area} fill="url(#sparkFill)" />
        <path d={line} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" style={{ filter: `drop-shadow(0 2px 6px ${color}55)` }} />
      </g>
    </svg>
  );
}
