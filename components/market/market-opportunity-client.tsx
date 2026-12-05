"use client";

import { useMemo, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";

// Company base — FY 2026-27 actual brokerage revenue (₹ Cr). Planning anchor
// for "where the company goes" if we enter a new market.
const BASE_BROKERAGE_CR = 28.97; // ≈ ₹2896.5 L YTD actual
const BASE_PROFIT_CR = 9.89; //   ≈ ₹988.8 L EBITDA

// Target segments — illustrative addressable pools (₹ Cr), typical broker
// economics and the market trend. Figures are planning estimates, not advice.
const SEGMENTS = [
  { name: "Creator Economy", scope: "Income, legal, identity & scam cover for monetised creators, founders & freelancers.", pool: 2500, brokPct: 12, costPct: 45, stance: "Aggressive", trend: "~20L monetised creators; BCG sees 2–2.5M by 2025. Membership-wrapped covers, day-one onboarding." },
  { name: "Gig & Platform Workers", scope: "Accident & micro-health for delivery, mobility and platform fleets.", pool: 1800, brokPct: 10, costPct: 40, stance: "Moderate", trend: "High volume / low ticket; embedded at worker onboarding, paid per active week." },
  { name: "EV & Rooftop Solar", scope: "Battery & asset warranty and parametric cover for EV and solar.", pool: 3200, brokPct: 11.5, costPct: 42, stance: "Aggressive", trend: "Grows with EV & solar adoption; parametric, no-claim-form service." },
  { name: "SME Embedded", scope: "At-checkout covers inside SME & marketplace journeys (API-first).", pool: 4000, brokPct: 12.5, costPct: 38, stance: "Moderate", trend: "Embedded insurance scaling via APIs; sold inside a brand's journey." },
  { name: "Specialty / Parametric", scope: "Trip, shipment, event & weather parametric programs, reinsurer-backed.", pool: 1500, brokPct: 15, costPct: 48, stance: "Aggressive", trend: "Design / Run / Service model; strongest brokerage %, higher cost-to-serve." },
  { name: "Distributor-AI", scope: "AI-efficient distribution for dealers, brokers & corporate agents.", pool: 5000, brokPct: 8, costPct: 35, stance: "Conservative", trend: "IRDAI commission-cap proposals push cost-efficient, tech-led distribution." },
  // --- More targeted niches ---
  { name: "Cyber & UPI Scam", scope: "Instant micro-cover for UPI/phishing fraud, individual & SME cyber, data-breach liability.", pool: 2200, brokPct: 13, costPct: 40, stance: "Aggressive", trend: "UPI fraud at record highs; 24-hour provisional payout embedded in pay apps is a land-grab." },
  { name: "Senior & Elder Care", scope: "OPD-led health, home-nursing, fall & critical-illness cover for 60+ and their adult children.", pool: 3500, brokPct: 11, costPct: 46, stance: "Moderate", trend: "Ageing India + NRI children paying for parents; subscription home-care wrap." },
  { name: "Climate & Parametric Agri", scope: "Rainfall, heat & yield-index cover for farmers, FPOs and agri-supply chains.", pool: 2800, brokPct: 12, costPct: 50, stance: "Aggressive", trend: "Weather volatility + govt push; index triggers auto-pay, no surveyor, reinsurer-backed." },
  { name: "Pet & Companion Animal", scope: "Pet health, surgery, third-party liability and lost-pet reunion cover.", pool: 900, brokPct: 14, costPct: 44, stance: "Moderate", trend: "Urban pet boom; high attach via vet clinics & pet-commerce, strong brokerage %." },
  { name: "Women & Femtech Health", scope: "Maternity, fertility, screening & women-specific critical-illness, sold D2C.", pool: 1600, brokPct: 12.5, costPct: 43, stance: "Moderate", trend: "Under-served; femtech apps as embedded distribution; loyalty + repeat premium." },
  { name: "Drone & Commercial UAV", scope: "Hull, third-party & payload cover for commercial drones, agri-spray & logistics UAVs.", pool: 700, brokPct: 16, costPct: 47, stance: "Conservative", trend: "DGCA-regulated growth; niche, highest brokerage %, specialist underwriting." },
] as const;

type Stance = "Conservative" | "Moderate" | "Aggressive";

// Entry strategy presets. capture = default share of the pool pursued;
// costMult scales cost-to-serve (buy share = spend more); years = time to scale.
const SCENARIOS: Record<Stance, { capture: number; costMult: number; years: number; color: string; blurb: string; play: string }> = {
  Conservative: { capture: 2, costMult: 0.9, years: 4, color: "#1C3687", blurb: "Protect margin. Enter only where brokerage % is high and cost-to-serve low. Slow, self-funded, low risk.", play: "Pilot 1–2 segments, keep opex lean, prove unit economics before scaling." },
  Moderate: { capture: 4, costMult: 1.0, years: 3, color: "#00875a", blurb: "Balanced land-and-expand. Normal cost-to-serve, steady capture, diversified across a few segments.", play: "Run 3–4 segments in parallel; reinvest profit into the winners." },
  Aggressive: { capture: 7, costMult: 1.25, years: 2, color: "#ED1B2F", blurb: "Buy share fast. Spend ahead of revenue on distribution, tech & brand. Margin compresses near-term, scale later.", play: "Attack high-pool segments hard, embed everywhere, out-invest rivals before caps bite." },
};
const STANCE_ORDER: Stance[] = ["Conservative", "Moderate", "Aggressive"];

// Map a capture % back to the matching strategy (midpoints between the
// 2% / 4% / 7% defaults) so dragging the slider auto-selects the stance.
function stanceForCapture(pct: number): Stance {
  if (pct <= 3) return "Conservative";
  if (pct <= 5.5) return "Moderate";
  return "Aggressive";
}

// World-first product concepts — blue-ocean, India-relevant, built to go viral.
// Concepts for the product lab; each needs reinsurer backing + IRDAI approval.
const VIRAL = [
  { icon: "📉", name: "Streak Shield", hook: "“The algorithm demoted me — and I still got paid.”", how: "Parametric income-protection for creators: if verified reach / payout drops beyond a threshold month-on-month (not due to policy violations), auto-pays an income top-up.", target: "Creator Economy", first: "No underwriter covers algorithmic de-ranking as a parametric trigger." },
  { icon: "⚡", name: "Scam-Back 24h", hook: "“Scammed at 2pm, money back by tomorrow.”", how: "Micro-cover embedded in UPI / pay apps: provisional payout within 24h on a reported UPI/phishing fraud up to a capped limit, while the bank investigates.", target: "Cyber & UPI Scam", first: "World-first instant provisional payout on UPI fraud, embedded at the point of payment." },
  { icon: "🌧️", name: "Rain-or-Refund", hook: "“It rained on my event — the payout hit my phone before the guests left.”", how: "Parametric weather cover on a booked date & pin-code: rainfall/heat above a trigger auto-pays, zero claim form, settled against a weather index.", target: "Climate & Parametric Agri", first: "Consumer-grade, one-tap parametric weather cover for events & trips at scale." },
  { icon: "📝", name: "Exam Guardian", hook: "“Fell sick on exam day — didn't lose the year.”", how: "Parametric student cover: hospitalisation on/around a notified exam date, or an official exam postponement, pays re-coaching / drop-year support.", target: "Senior & Elder Care / Family", first: "No one prices India's exam-day risk as an insurable, auto-triggered event." },
  { icon: "🔥", name: "Heatwave Halt", hook: "“Too hot to work — income didn't stop.”", how: "Parametric day-wage protection for gig & outdoor workers and small shops: temperature above a city threshold triggers a per-day income top-up.", target: "Gig & Platform Workers", first: "First climate-indexed income cover for India's informal workforce." },
  { icon: "🪞", name: "Deepfake Defense", hook: "“Someone faked my face — insurance fixed it.”", how: "Cover for takedown, legal and reputation-repair costs if your likeness or voice is deepfaked, plus a rapid-response concierge.", target: "Creator Economy", first: "First consumer deepfake-liability & reputation-repair product." },
  { icon: "💍", name: "Ghosted Cover", hook: "“The wedding was called off — the deposits weren't lost.”", how: "Event-cancellation cover that pays non-refundable vendor deposits if a wedding is called off within a notice window, incl. cold-feet, cleanly defined.", target: "Specialty / Parametric", first: "First to insure the emotional, non-force-majeure wedding cancellation in India." },
  { icon: "🐾", name: "Pet-Parent Peace", hook: "“Lost my dog — the city helped me find him, and it was covered.”", how: "Pet health bundled with a lost-pet reunion package: funds a social-reward alert, QR tag and vet-network, viral by design via the reunion stories.", target: "Pet & Companion Animal", first: "First to package lost-pet reunion mechanics into a mainstream pet cover." },
];

const Cr = (v: number) => `₹${v.toFixed(1)} Cr`;
const STANCE_COLOR: Record<string, string> = { Conservative: "#1C3687", Moderate: "#00875a", Aggressive: "#ED1B2F" };

export default function MarketOpportunityClient() {
  const [scenario, setScenario] = useState<Stance>("Moderate");
  const [idx, setIdx] = useState(0);
  const seg = SEGMENTS[idx];
  const sc = SCENARIOS[scenario];
  const [capturePct, setCapturePct] = useState(sc.capture);

  // Picking a strategy snaps the slider to that strategy's default capture.
  function pickScenario(k: Stance) {
    setScenario(k);
    setCapturePct(SCENARIOS[k].capture);
  }
  // Dragging the slider auto-selects the matching strategy (two-way binding).
  function setCapture(v: number) {
    setCapturePct(v);
    setScenario(stanceForCapture(v));
  }

  // Selected segment P&L under the chosen strategy.
  const calc = useMemo(() => {
    const premium = (seg.pool * capturePct) / 100;
    const brokerage = (premium * seg.brokPct) / 100;
    const cost = (brokerage * seg.costPct * sc.costMult) / 100;
    const profit = brokerage - cost;
    const margin = brokerage > 0 ? (profit / brokerage) * 100 : 0;
    return { premium, brokerage, cost, profit, margin };
  }, [seg, capturePct, sc.costMult]);

  // Company trajectory — where we land if we attack THIS market at this strategy.
  const traj = useMemo(() => {
    const newBrokerage = BASE_BROKERAGE_CR + calc.brokerage;
    const newProfit = BASE_PROFIT_CR + calc.profit;
    const growthPct = (calc.brokerage / BASE_BROKERAGE_CR) * 100;
    return { newBrokerage, newProfit, growthPct };
  }, [calc]);

  // Full-portfolio ceiling — the whole target book run at this strategy's capture.
  const portfolio = useMemo(() => {
    let premium = 0, brokerage = 0, cost = 0;
    for (const s of SEGMENTS) {
      const p = (s.pool * sc.capture) / 100;
      const b = (p * s.brokPct) / 100;
      premium += p;
      brokerage += b;
      cost += (b * s.costPct * sc.costMult) / 100;
    }
    const profit = brokerage - cost;
    const margin = brokerage > 0 ? (profit / brokerage) * 100 : 0;
    const combined = BASE_BROKERAGE_CR + brokerage;
    const multiple = combined / BASE_BROKERAGE_CR;
    return { premium, brokerage, cost, profit, margin, combined, multiple };
  }, [sc.capture, sc.costMult]);

  return (
    <div className="space-y-4">
      {/* Entry strategy selector */}
      <Card>
        <CardHeader title="Entry Strategy — how hard do we attack?" tag={{ label: scenario, tone: scenario === "Aggressive" ? "red" : scenario === "Moderate" ? "green" : "navy" }} />
        <CardBody>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            {STANCE_ORDER.map((k) => {
              const s = SCENARIOS[k];
              const active = scenario === k;
              return (
                <button key={k} onClick={() => pickScenario(k)}
                  className={`text-left rounded-xl border p-3.5 transition ${active ? "border-transparent text-white shadow-sm" : "bg-white border-[var(--border)] hover:border-navy"}`}
                  style={active ? { background: s.color } : undefined}>
                  <div className="flex items-center justify-between">
                    <span className={`text-[13px] font-bold ${active ? "text-white" : "text-navy"}`}>{k}</span>
                    <span className={`text-[10px] font-mono font-bold ${active ? "text-white/90" : "text-ink-subtle"}`}>{s.capture}% capture</span>
                  </div>
                  <p className={`text-[11px] mt-1.5 leading-snug ${active ? "text-white/90" : "text-ink-muted"}`}>{s.blurb}</p>
                  <div className={`text-[10px] mt-2 font-semibold ${active ? "text-white/80" : "text-ink-subtle"}`}>
                    Cost-to-serve ×{s.costMult.toFixed(2)} · scales in ~{s.years} yrs
                  </div>
                </button>
              );
            })}
          </div>
          <div className="mt-3 text-[11.5px] text-ink-muted bg-navy/[0.04] rounded-lg px-3 py-2 leading-snug">
            <span className="font-semibold text-navy">Play:</span> {sc.play}
          </div>
        </CardBody>
      </Card>

      {/* Future of insurance trends removed from here to keep the focus on strategy — kept below. */}

      {/* Target segment selector */}
      <Card>
        <CardHeader title="Target a Market — scope & opportunity" tag={{ label: `${SEGMENTS.length} targets`, tone: "navy" }} />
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
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded text-white" style={{ background: STANCE_COLOR[seg.stance] }}>{seg.stance} fit</span>
              </div>
              <p className="text-[12px] text-ink-muted mt-1.5 leading-snug">{seg.scope}</p>
              <div className="mt-3 text-[11.5px] text-ink-muted bg-navy/[0.04] rounded-lg px-3 py-2 leading-snug">
                <span className="font-semibold text-navy">Trend:</span> {seg.trend}
              </div>
              <div className="mt-4">
                <div className="text-[10px] uppercase tracking-wider font-bold text-ink-subtle mb-1">Share of pool you capture <span className="text-ink-muted normal-case font-semibold">— drag to auto-pick strategy</span></div>
                <div className="flex items-center gap-3">
                  <input type="range" min={1} max={30} value={capturePct} onChange={(e) => setCapture(Number(e.target.value))} className="flex-1 accent-navy" />
                  <span className="font-mono text-[13px] font-bold text-navy w-12 text-right">{capturePct}%</span>
                </div>
                <div className="text-[10.5px] text-ink-subtle mt-1">Addressable premium pool ≈ {Cr(seg.pool)}</div>
              </div>
            </div>

            {/* If we attack this market → revenue & profit */}
            <div className="lg:col-span-2">
              <div className="flex items-center justify-between mb-2">
                <div className="text-[12px] font-semibold text-ink-muted">P&amp;L impact — attacking <span className="text-navy font-bold">{seg.name}</span></div>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded text-white" style={{ background: sc.color }}>{scenario} · {capturePct}%</span>
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <Tile label="Premium intermediated" value={Cr(calc.premium)} tone="navy" big />
                <Tile label="Brokerage revenue" value={Cr(calc.brokerage)} sub={`${seg.brokPct}% of premium`} tone="green" big />
                <Tile label="Cost to serve" value={Cr(calc.cost)} sub={`${seg.costPct}% ×${sc.costMult.toFixed(2)}`} tone="red" big />
                <Tile label="Profit" value={Cr(calc.profit)} sub={`${calc.margin.toFixed(0)}% margin`} tone="gold" big />
              </div>

              {/* Where the company goes */}
              <div className="mt-3 rounded-xl border border-navy/15 bg-navy/[0.03] p-3.5">
                <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle mb-2">Where the company goes if we attack</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                  <div>
                    <div className="text-[10px] text-ink-subtle font-semibold">Brokerage today</div>
                    <div className="font-mono text-[16px] font-bold text-ink">{Cr(BASE_BROKERAGE_CR)}</div>
                  </div>
                  <div className="text-center">
                    <div className="text-[18px]" style={{ color: sc.color }}>→</div>
                    <div className="text-[10px] font-bold" style={{ color: sc.color }}>+{Cr(calc.brokerage)} · {traj.growthPct.toFixed(0)}%</div>
                    <div className="text-[9.5px] text-ink-subtle">over ~{sc.years} yrs</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-ink-subtle font-semibold">Brokerage after</div>
                    <div className="font-mono text-[18px] font-bold text-edgreen">{Cr(traj.newBrokerage)}</div>
                  </div>
                </div>
                <Bar base={BASE_BROKERAGE_CR} add={calc.brokerage} color={sc.color} />
              </div>

              <div className="mt-3 rounded-lg border border-edgreen/20 bg-edgreen-50 px-4 py-2.5 text-[12px] text-ink-muted">
                <span className="font-bold text-edgreen">Cost to meet this revenue:</span> {Cr(calc.cost)} ({seg.costPct}% of brokerage ×{sc.costMult.toFixed(2)} for a {scenario.toLowerCase()} push — distribution, servicing, tech & claims).
                Capturing <b>{capturePct}%</b> of {seg.name} adds <b className="text-navy">{Cr(calc.brokerage)}</b> at a <b>{calc.margin.toFixed(0)}%</b> margin.
              </div>
            </div>
          </div>
        </CardBody>
      </Card>

      {/* Full-portfolio ceiling */}
      <Card>
        <CardHeader title="Full-book ceiling — all targets at this strategy" tag={{ label: `${scenario} · ${sc.capture}%`, tone: scenario === "Aggressive" ? "red" : scenario === "Moderate" ? "green" : "navy" }} />
        <CardBody>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <Tile label="New premium" value={Cr(portfolio.premium)} tone="navy" />
            <Tile label="New brokerage" value={Cr(portfolio.brokerage)} sub={`across ${SEGMENTS.length} targets`} tone="green" />
            <Tile label="New cost to serve" value={Cr(portfolio.cost)} tone="red" />
            <Tile label="New profit" value={Cr(portfolio.profit)} sub={`${portfolio.margin.toFixed(0)}% margin`} tone="gold" />
            <Tile label="Company brokerage" value={Cr(portfolio.combined)} sub={`${portfolio.multiple.toFixed(1)}× today`} tone="navy" />
          </div>
          <p className="text-[11px] text-ink-muted mt-3 leading-snug">
            Theoretical ceiling if every target is pursued at the {scenario.toLowerCase()} capture of {sc.capture}% — a planning upper bound, not a forecast. Realistically you phase into 2–4 segments at a time (see the strategy "Play" above).
          </p>
        </CardBody>
      </Card>

      {/* World-first product lab */}
      <Card>
        <CardHeader title="🧪 Product Lab — world-first covers built to go viral" tag={{ label: "Blue ocean", tone: "gold" }} />
        <CardBody>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {VIRAL.map((p) => (
              <div key={p.name} className="rounded-xl border border-[var(--border)] p-3.5 hover:border-navy transition">
                <div className="flex items-center gap-2">
                  <span className="text-[18px]">{p.icon}</span>
                  <span className="text-[13px] font-bold text-navy">{p.name}</span>
                  <span className="ml-auto text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-gold/15 text-gold">World-first</span>
                </div>
                <div className="text-[12px] italic text-ink mt-1.5 leading-snug">{p.hook}</div>
                <p className="text-[11.5px] text-ink-muted mt-1.5 leading-snug">{p.how}</p>
                <div className="flex items-center justify-between mt-2 pt-2 border-t border-[var(--border)]">
                  <span className="text-[10px] text-ink-subtle">Target: <span className="font-semibold text-navy">{p.target}</span></span>
                </div>
                <div className="text-[10px] text-edgreen font-semibold mt-1 leading-snug">★ {p.first}</div>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-ink-muted mt-3 leading-snug">
            Concepts for the pipeline — each would need reinsurer capacity and IRDAI product approval before launch. The viral edge is the <b>trigger</b> (parametric, instant, no claim form) and the <b>story</b> (shareable payouts). As a broker, Edme can co-design these with insurers under a Design / Run / Service model and own the distribution.
          </p>
        </CardBody>
      </Card>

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

      <p className="text-[11px] text-ink-muted">
        Figures are planning estimates (addressable pools, broker economics) drawn from public market commentary, not investment advice.
        Pick an entry strategy and a target to scenario-test how aggressively to enter each market and where the company lands.
      </p>
    </div>
  );
}

const TRENDS = [
  { icon: "⚖️", t: "IRDAI commission caps", body: "Proposed caps — 0% motor TP, 5% motor OD, 2.5% group health.", todo: "Shift mix to fee / subscription and specialty where caps don't bite." },
  { icon: "🤖", t: "AI-native distribution", body: "AI onboarding, monitoring and claim intake; humans approve claims.", todo: "Automate the funnel; keep people on approvals & legal — lower cost per policy." },
  { icon: "🧩", t: "Embedded insurance", body: "Covers sold at checkout, inside a partner's journey, no claim form.", todo: "Build API-first embedded programs with marketplaces & OEMs." },
  { icon: "🛡", t: "Specialty & parametric", body: "Reinsurer-backed programs for new risks (EV, gig, events, shipment).", todo: "Launch 2–3 specialty lines; capture the highest brokerage %." },
];

function Bar({ base, add, color }: { base: number; add: number; color: string }) {
  const total = base + add;
  const basePct = total > 0 ? (base / total) * 100 : 100;
  const addPct = 100 - basePct;
  return (
    <div className="mt-3 h-2.5 w-full rounded-full overflow-hidden bg-[var(--border)] flex">
      <div className="h-full bg-navy" style={{ width: `${basePct}%` }} title="Brokerage today" />
      <div className="h-full" style={{ width: `${addPct}%`, background: color }} title="New brokerage" />
    </div>
  );
}

function Tile({ label, value, sub, tone, big }: { label: string; value: string; sub?: string; tone: "navy" | "green" | "red" | "gold"; big?: boolean }) {
  const color = { navy: "text-navy", green: "text-edgreen", red: "text-edred", gold: "text-gold" }[tone];
  return (
    <Card>
      <CardBody className={big ? "py-4" : "py-3"}>
        <div className="text-[9.5px] uppercase tracking-wider font-bold text-ink-subtle">{label}</div>
        <div className={`font-mono font-bold mt-0.5 ${color} ${big ? "text-[26px] lg:text-[30px] leading-tight" : "text-[18px]"}`}>{value}</div>
        {sub && <div className="text-[9.5px] text-ink-muted mt-0.5">{sub}</div>}
      </CardBody>
    </Card>
  );
}
