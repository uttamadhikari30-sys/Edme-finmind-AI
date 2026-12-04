"use client";

import { useMemo, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";

// Target segments — illustrative addressable pools (₹ Cr), typical broker
// economics and the market trend. Figures are planning estimates, not advice.
const SEGMENTS = [
  { name: "Creator Economy", scope: "Income, legal, identity & scam cover for monetised creators, founders & freelancers.", pool: 2500, brokPct: 12, costPct: 45, stance: "Aggressive", trend: "~20L monetised creators; BCG sees 2–2.5M by 2025. Membership-wrapped covers, day-one onboarding." },
  { name: "Gig & Platform Workers", scope: "Accident & micro-health for delivery, mobility and platform fleets.", pool: 1800, brokPct: 10, costPct: 40, stance: "Moderate", trend: "High volume / low ticket; embedded at worker onboarding, paid per active week." },
  { name: "EV & Rooftop Solar", scope: "Battery & asset warranty and parametric cover for EV and solar.", pool: 3200, brokPct: 11.5, costPct: 42, stance: "Aggressive", trend: "Grows with EV & solar adoption; parametric, no-claim-form service." },
  { name: "SME Embedded", scope: "At-checkout covers inside SME & marketplace journeys (API-first).", pool: 4000, brokPct: 12.5, costPct: 38, stance: "Moderate", trend: "Embedded insurance scaling via APIs; sold inside a brand's journey." },
  { name: "Specialty / Parametric", scope: "Trip, shipment, event & weather parametric programs, reinsurer-backed.", pool: 1500, brokPct: 15, costPct: 48, stance: "Aggressive", trend: "Design / Run / Service model; strongest brokerage %, higher cost-to-serve." },
  { name: "Distributor-AI", scope: "AI-efficient distribution for dealers, brokers & corporate agents.", pool: 5000, brokPct: 8, costPct: 35, stance: "Conservative", trend: "IRDAI commission-cap proposals push cost-efficient, tech-led distribution." },
] as const;

const TRENDS = [
  { icon: "⚖️", t: "IRDAI commission caps", body: "Proposed caps — 0% motor TP, 5% motor OD, 2.5% group health.", todo: "Shift mix to fee / subscription and specialty where caps don't bite." },
  { icon: "🤖", t: "AI-native distribution", body: "AI onboarding, monitoring and claim intake; humans approve claims.", todo: "Automate the funnel; keep people on approvals & legal — lower cost per policy." },
  { icon: "🧩", t: "Embedded insurance", body: "Covers sold at checkout, inside a partner's journey, no claim form.", todo: "Build API-first embedded programs with marketplaces & OEMs." },
  { icon: "🛡", t: "Specialty & parametric", body: "Reinsurer-backed programs for new risks (EV, gig, events, shipment).", todo: "Launch 2–3 specialty lines; capture the highest brokerage %." },
];

const Cr = (v: number) => `₹${v.toFixed(1)} Cr`;
const STANCE_COLOR: Record<string, string> = { Conservative: "#1C3687", Moderate: "#00875a", Aggressive: "#ED1B2F" };

export default function MarketOpportunityClient() {
  const [idx, setIdx] = useState(0);
  const seg = SEGMENTS[idx];
  const [capturePct, setCapturePct] = useState(5); // % of the addressable pool we capture

  const calc = useMemo(() => {
    const premium = (seg.pool * capturePct) / 100; // ₹Cr of premium intermediated
    const brokerage = (premium * seg.brokPct) / 100;
    const cost = (brokerage * seg.costPct) / 100;
    const profit = brokerage - cost;
    const margin = brokerage > 0 ? (profit / brokerage) * 100 : 0;
    return { premium, brokerage, cost, profit, margin };
  }, [seg, capturePct]);

  return (
    <div className="space-y-4">
      {/* Future of insurance — trends + what to do */}
      <div>
        <div className="text-[14px] font-bold text-navy mb-2">The Future of Insurance — trends &amp; what to do</div>
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-3">
          {TRENDS.map((tr) => (
            <Card key={tr.t}>
              <CardBody className="py-3.5">
                <div className="text-[18px]">{tr.icon}</div>
                <div className="text-[13px] font-bold text-navy mt-1">{tr.t}</div>
                <div className="text-[11.5px] text-ink-muted mt-1 leading-snug">{tr.body}</div>
                <div className="mt-2 text-[11px] text-edgreen font-semibold leading-snug">→ {tr.todo}</div>
              </CardBody>
            </Card>
          ))}
        </div>
      </div>

      {/* Target segment selector */}
      <Card>
        <CardHeader title="Target a Market — scope & opportunity" tag={{ label: `${SEGMENTS.length} segments`, tone: "navy" }} />
        <CardBody>
          <div className="flex flex-wrap gap-2 mb-4">
            {SEGMENTS.map((s, i) => (
              <button key={s.name} onClick={() => setIdx(i)}
                className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold transition border ${
                  i === idx ? "bg-navy text-white border-navy" : "bg-white text-ink-muted border-[var(--border)] hover:border-navy hover:text-navy"
                }`}>
                {s.name}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-1">
              <div className="flex items-center gap-2">
                <div className="text-[15px] font-bold text-navy">{seg.name}</div>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded text-white" style={{ background: STANCE_COLOR[seg.stance] }}>{seg.stance}</span>
              </div>
              <p className="text-[12px] text-ink-muted mt-1.5 leading-snug">{seg.scope}</p>
              <div className="mt-3 text-[11.5px] text-ink-muted bg-navy/[0.04] rounded-lg px-3 py-2 leading-snug">
                <span className="font-semibold text-navy">Trend:</span> {seg.trend}
              </div>
              <div className="mt-4">
                <div className="text-[10px] uppercase tracking-wider font-bold text-ink-subtle mb-1">Share of pool you capture</div>
                <div className="flex items-center gap-3">
                  <input type="range" min={1} max={30} value={capturePct} onChange={(e) => setCapturePct(Number(e.target.value))} className="flex-1 accent-navy" />
                  <span className="font-mono text-[13px] font-bold text-navy w-12 text-right">{capturePct}%</span>
                </div>
                <div className="text-[10.5px] text-ink-subtle mt-1">Addressable premium pool ≈ {Cr(seg.pool)}</div>
              </div>
            </div>

            {/* If we attack this market → revenue & profit */}
            <div className="lg:col-span-2">
              <div className="text-[12px] font-semibold text-ink-muted mb-2">If we enter this market…</div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Tile label="Premium intermediated" value={Cr(calc.premium)} tone="navy" />
                <Tile label="Brokerage revenue" value={Cr(calc.brokerage)} sub={`${seg.brokPct}% of premium`} tone="green" />
                <Tile label="Cost to serve" value={Cr(calc.cost)} sub={`${seg.costPct}% of brokerage`} tone="red" />
                <Tile label="Profit" value={Cr(calc.profit)} sub={`${calc.margin.toFixed(0)}% margin`} tone="gold" />
              </div>
              <div className="mt-3 rounded-lg border border-edgreen/20 bg-edgreen-50 px-4 py-2.5 text-[12px] text-ink-muted">
                <span className="font-bold text-edgreen">Estimated cost to meet this revenue:</span> {Cr(calc.cost)} ({seg.costPct}% of brokerage — distribution, servicing, tech & claims).
                Capturing <b>{capturePct}%</b> of the {seg.name} pool would add <b className="text-navy">{Cr(calc.brokerage)}</b> brokerage at a <b>{calc.margin.toFixed(0)}%</b> margin.
              </div>
            </div>
          </div>
        </CardBody>
      </Card>

      <p className="text-[11px] text-ink-muted">
        Figures are planning estimates (addressable pools, broker economics) drawn from public market commentary, not investment advice.
        Use the slider to scenario-test how aggressively to enter each market.
      </p>
    </div>
  );
}

function Tile({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone: "navy" | "green" | "red" | "gold" }) {
  const color = { navy: "text-navy", green: "text-edgreen", red: "text-edred", gold: "text-gold" }[tone];
  return (
    <Card>
      <CardBody className="py-3">
        <div className="text-[9.5px] uppercase tracking-wider font-bold text-ink-subtle">{label}</div>
        <div className={`font-mono text-[18px] font-bold mt-0.5 ${color}`}>{value}</div>
        {sub && <div className="text-[9.5px] text-ink-muted mt-0.5">{sub}</div>}
      </CardBody>
    </Card>
  );
}
