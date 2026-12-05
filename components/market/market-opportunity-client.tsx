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
// Each carries an underwriter's view (perils, trigger, exclusions, data,
// capacity), a post-launch operating journey, and a premium-calculator config.
type ViralProduct = {
  icon: string; name: string; hook: string; how: string; target: string; first: string;
  structure: string; // product structure in one line
  steps: string[]; // what happens after you launch — operating & claims journey
  uw: { perils: string; trigger: string; exclusions: string; data: string; capacity: string };
  calc: {
    siLabel: string; siUnit: string; min: number; max: number; step: number; defaultSI: number;
    baseRatePct: number; // pure annual risk rate as % of sum insured
    expectedLossRatio: number; // % — illustrative
    tiers: { label: string; mult: number }[];
    periods: { label: string; factor: number }[];
    payoutLabel: string; payoutPctOfSI: number; // illustrative payout per valid claim
  };
};

const VIRAL: ViralProduct[] = [
  {
    icon: "📉", name: "Streak Shield", hook: "“The algorithm demoted me — and I still got paid.”",
    how: "Parametric income-protection for creators: if verified reach / payout drops beyond a threshold month-on-month (not due to policy violations), auto-pays an income top-up.",
    target: "Creator Economy", first: "No underwriter covers algorithmic de-ranking as a parametric trigger.",
    structure: "Parametric income protection · monthly index trigger · reinsurer-backed",
    steps: [
      "Creator links their platform analytics (read-only API) and picks a monthly benefit.",
      "A baseline 3-month average payout/reach is locked as the index reference.",
      "Each month the index is auto-measured; a drop beyond the trigger (e.g. −40%) fires a claim.",
      "Policy violations / self-inflicted takedowns are screened out; valid drops auto-pay in 72h.",
      "Benefit caps at the insured monthly amount; resets as the index recovers.",
    ],
    uw: { perils: "Involuntary income loss from platform de-ranking / demonetisation", trigger: "Verified month-on-month reach or payout drop beyond threshold vs rolling baseline", exclusions: "Community-guideline / policy violations, voluntary breaks, fraud, account sale", data: "Platform analytics API + payout statements", capacity: "Facultative reinsurance; parametric index wording" },
    calc: { siLabel: "Monthly income insured", siUnit: "₹/mo", min: 10000, max: 500000, step: 5000, defaultSI: 100000, baseRatePct: 7, expectedLossRatio: 55, tiers: [{ label: "Nano / stable niche", mult: 0.8 }, { label: "Mid creator", mult: 1.0 }, { label: "Top / volatile reach", mult: 1.4 }], periods: [{ label: "Annual", factor: 1 }, { label: "6 months", factor: 0.6 }, { label: "Quarter", factor: 0.35 }], payoutLabel: "Monthly benefit paid on a valid drop", payoutPctOfSI: 100 },
  },
  {
    icon: "⚡", name: "Scam-Back 24h", hook: "“Scammed at 2pm, money back by tomorrow.”",
    how: "Micro-cover embedded in UPI / pay apps: provisional payout within 24h on a reported UPI/phishing fraud up to a capped limit, while the bank investigates.",
    target: "Cyber & UPI Scam", first: "World-first instant provisional payout on UPI fraud, embedded at the point of payment.",
    structure: "Embedded micro-cover · per-incident limit · 24h provisional payout",
    steps: [
      "Cover is attached at checkout inside the pay app for a small monthly premium.",
      "Victim reports a fraudulent debit in-app and files the mandatory cyber-cell / bank complaint.",
      "Fraud-scoring model validates the claim; a provisional payout up to the limit lands in 24h.",
      "On final bank adjudication the provisional amount is reconciled (clawed back if the bank refunds).",
      "Repeat-claim and mule-account patterns are flagged to control moral hazard.",
    ],
    uw: { perils: "First-party loss from UPI / phishing / social-engineering fraud", trigger: "Reported unauthorised debit + registered complaint reference", exclusions: "Self-transfer, shared credentials, gambling, business accounts, repeat offenders", data: "Device & transaction risk signals, complaint reference, bank chargeback status", capacity: "Quota-share treaty; tight per-incident & annual caps" },
    calc: { siLabel: "Per-incident cover limit", siUnit: "₹", min: 5000, max: 100000, step: 1000, defaultSI: 25000, baseRatePct: 4, expectedLossRatio: 60, tiers: [{ label: "Light user", mult: 0.8 }, { label: "Regular UPI", mult: 1.0 }, { label: "Heavy / merchant", mult: 1.3 }], periods: [{ label: "Annual", factor: 1 }, { label: "6 months", factor: 0.6 }, { label: "Monthly", factor: 0.12 }], payoutLabel: "Provisional payout per valid fraud", payoutPctOfSI: 100 },
  },
  {
    icon: "🌧️", name: "Rain-or-Refund", hook: "“It rained on my event — the payout hit my phone before the guests left.”",
    how: "Parametric weather cover on a booked date & pin-code: rainfall/heat above a trigger auto-pays, zero claim form, settled against a weather index.",
    target: "Climate & Parametric Agri", first: "Consumer-grade, one-tap parametric weather cover for events & trips at scale.",
    structure: "Parametric weather · pin-code + date index · auto-settled",
    steps: [
      "Buyer picks the event date, pin-code and cover amount; a weather station/grid is mapped.",
      "The rainfall/heat trigger for that location & date is set and priced instantly.",
      "On the day, the index is read from the reference data source — no claim form, no surveyor.",
      "If the trigger is breached, the payout auto-credits to the buyer's UPI/wallet within hours.",
      "If not breached, the cover simply lapses — fully transparent, index-based settlement.",
    ],
    uw: { perils: "Event / trip disruption from excess rainfall or heat", trigger: "Rainfall (mm) or temperature above the agreed index at the mapped station on the date", exclusions: "Named cyclone exclusions, data-station outage (fallback grid), indoor events", data: "IMD / licensed weather-grid index", capacity: "Parametric reinsurance; basis-risk managed via grid selection" },
    calc: { siLabel: "Cover amount (event spend)", siUnit: "₹", min: 25000, max: 2000000, step: 25000, defaultSI: 200000, baseRatePct: 9, expectedLossRatio: 65, tiers: [{ label: "Dry season", mult: 0.6 }, { label: "Shoulder", mult: 1.0 }, { label: "Monsoon window", mult: 1.8 }], periods: [{ label: "Single event / day", factor: 1 }, { label: "Weekend (2 days)", factor: 1.7 }, { label: "Week", factor: 3.5 }], payoutLabel: "Payout if the trigger is breached", payoutPctOfSI: 100 },
  },
  {
    icon: "📝", name: "Exam Guardian", hook: "“Fell sick on exam day — didn't lose the year.”",
    how: "Parametric student cover: hospitalisation on/around a notified exam date, or an official exam postponement, pays re-coaching / drop-year support.",
    target: "Senior & Elder Care / Family", first: "No one prices India's exam-day risk as an insurable, auto-triggered event.",
    structure: "Parametric student cover · date-linked trigger · lump-sum benefit",
    steps: [
      "Parent registers the student, the exam(s) and dates, and selects the benefit.",
      "Cover window opens a few days around each notified exam date.",
      "A qualifying hospitalisation on/around the date, or an official postponement, triggers the claim.",
      "Hospital record / official notice validates it; the lump sum pays re-coaching or drop-year costs.",
      "Benefit is fixed and disclosed up front — no bills to itemise.",
    ],
    uw: { perils: "Missed exam from illness/injury or official postponement", trigger: "Hospitalisation within the exam window, or a published postponement notice", exclusions: "Pre-known conditions, voluntary absence, disciplinary debarment", data: "Hospital admission record, official exam-board notice", capacity: "Fixed-benefit treaty; anti-selection via waiting period" },
    calc: { siLabel: "Benefit (re-coaching / drop-year)", siUnit: "₹", min: 25000, max: 500000, step: 25000, defaultSI: 100000, baseRatePct: 5, expectedLossRatio: 55, tiers: [{ label: "Single exam", mult: 0.8 }, { label: "Multi-exam year", mult: 1.0 }, { label: "Competitive (NEET/JEE/UPSC)", mult: 1.3 }], periods: [{ label: "Full exam season", factor: 1 }, { label: "Single sitting", factor: 0.5 }], payoutLabel: "Lump-sum benefit on a valid claim", payoutPctOfSI: 100 },
  },
  {
    icon: "🔥", name: "Heatwave Halt", hook: "“Too hot to work — income didn't stop.”",
    how: "Parametric day-wage protection for gig & outdoor workers and small shops: temperature above a city threshold triggers a per-day income top-up.",
    target: "Gig & Platform Workers", first: "First climate-indexed income cover for India's informal workforce.",
    structure: "Parametric day-wage top-up · city heat index · per-day benefit",
    steps: [
      "Worker enrols (often employer/platform-sponsored) and sets a daily benefit.",
      "A city heat threshold (e.g. 44°C) is set as the index trigger for the season.",
      "Each day the max temperature breaches the threshold, a per-day benefit accrues automatically.",
      "Benefits batch-settle to the worker's account weekly — no claim to file.",
      "A seasonal cap on paid days controls aggregate exposure.",
    ],
    uw: { perils: "Lost daily earnings from heat-forced work stoppage", trigger: "Daily max temperature above the city threshold at the reference station", exclusions: "Indoor/AC roles, days already off, station-outage days (grid fallback)", data: "IMD station / licensed heat index", capacity: "Aggregate-capped parametric treaty; seasonal day limit" },
    calc: { siLabel: "Daily income benefit", siUnit: "₹/day", min: 200, max: 3000, step: 100, defaultSI: 600, baseRatePct: 8, expectedLossRatio: 65, tiers: [{ label: "Mild-heat zone", mult: 0.7 }, { label: "Hot zone", mult: 1.0 }, { label: "Extreme-heat city", mult: 1.5 }], periods: [{ label: "Summer season (90d)", factor: 1 }, { label: "Peak months (60d)", factor: 0.7 }], payoutLabel: "Benefit per qualifying hot day", payoutPctOfSI: 100 },
  },
  {
    icon: "🪞", name: "Deepfake Defense", hook: "“Someone faked my face — insurance fixed it.”",
    how: "Cover for takedown, legal and reputation-repair costs if your likeness or voice is deepfaked, plus a rapid-response concierge.",
    target: "Creator Economy", first: "First consumer deepfake-liability & reputation-repair product.",
    structure: "First-party indemnity · takedown + legal + PR · concierge response",
    steps: [
      "Policyholder registers reference likeness/voice samples for faster takedown proof.",
      "On a deepfake incident, they trigger the 24/7 concierge in-app.",
      "The response team issues platform takedowns and preserves evidence.",
      "Legal and reputation-repair costs are indemnified up to the sum insured.",
      "Optional monitoring scans for re-uploads and repeat abuse.",
    ],
    uw: { perils: "Costs from malicious synthetic media of the insured's likeness/voice", trigger: "Verified deepfake incident with takedown request filed", exclusions: "Consented/satire content, self-created media, defamation the insured authored", data: "Incident report, platform takedown logs, forensic verification", capacity: "Specialty liability treaty; per-incident & annual aggregate" },
    calc: { siLabel: "Sum insured (legal + repair)", siUnit: "₹", min: 100000, max: 5000000, step: 100000, defaultSI: 500000, baseRatePct: 3, expectedLossRatio: 50, tiers: [{ label: "Private individual", mult: 0.8 }, { label: "Creator / influencer", mult: 1.2 }, { label: "Public figure", mult: 1.6 }], periods: [{ label: "Annual", factor: 1 }, { label: "6 months", factor: 0.6 }], payoutLabel: "Indemnity up to sum insured", payoutPctOfSI: 100 },
  },
  {
    icon: "💍", name: "Ghosted Cover", hook: "“The wedding was called off — the deposits weren't lost.”",
    how: "Event-cancellation cover that pays non-refundable vendor deposits if a wedding is called off within a notice window, incl. cold-feet, cleanly defined.",
    target: "Specialty / Parametric", first: "First to insure the emotional, non-force-majeure wedding cancellation in India.",
    structure: "Event-cancellation indemnity · deposits basis · defined notice window",
    steps: [
      "Couple/family declares the wedding date and total non-refundable vendor deposits.",
      "Cover is priced on the deposits at risk and how close to the date it is bought.",
      "If the wedding is called off within the defined window, they file with vendor invoices.",
      "Validated non-refundable deposits are indemnified up to the sum insured.",
      "A waiting period and documentation requirement control anti-selection.",
    ],
    uw: { perils: "Loss of non-refundable deposits on wedding cancellation", trigger: "Cancellation within the covered window with proof of forfeited deposits", exclusions: "Already-planned cancellation at inception, undocumented cash, recoverable deposits", data: "Vendor contracts & invoices, cancellation declaration", capacity: "Specialty event treaty; waiting period + sub-limits per vendor" },
    calc: { siLabel: "Non-refundable deposits", siUnit: "₹", min: 100000, max: 5000000, step: 100000, defaultSI: 500000, baseRatePct: 4, expectedLossRatio: 55, tiers: [{ label: "Booked >6 months out", mult: 0.8 }, { label: "Standard", mult: 1.0 }, { label: "Within 60 days", mult: 1.3 }], periods: [{ label: "To event date", factor: 1 }], payoutLabel: "Indemnity for forfeited deposits", payoutPctOfSI: 100 },
  },
  {
    icon: "🐾", name: "Pet-Parent Peace", hook: "“Lost my dog — the city helped me find him, and it was covered.”",
    how: "Pet health bundled with a lost-pet reunion package: funds a social-reward alert, QR tag and vet-network, viral by design via the reunion stories.",
    target: "Pet & Companion Animal", first: "First to package lost-pet reunion mechanics into a mainstream pet cover.",
    structure: "Pet health indemnity + lost-pet reunion module · vet network",
    steps: [
      "Owner enrols the pet, uploads vet records and activates the QR reunion tag.",
      "Health cover runs like standard indemnity (surgery, illness, third-party).",
      "If the pet goes missing, a one-tap alert funds a social reward and local push.",
      "Finders scan the QR tag; the vet-network and reward logic drive the reunion.",
      "Reunion stories become organic, shareable marketing.",
    ],
    uw: { perils: "Pet illness/injury, third-party liability, lost-pet costs", trigger: "Vet treatment claim, or a reported missing-pet event for the reunion module", exclusions: "Pre-existing conditions, breeding, elective procedures, waiting period", data: "Vet records, microchip/QR registry, claim invoices", capacity: "Health treaty + capped reunion sub-limit" },
    calc: { siLabel: "Annual health sum insured", siUnit: "₹", min: 20000, max: 300000, step: 10000, defaultSI: 50000, baseRatePct: 6, expectedLossRatio: 60, tiers: [{ label: "Young pet", mult: 0.8 }, { label: "Adult", mult: 1.0 }, { label: "Senior / breed-prone", mult: 1.4 }], periods: [{ label: "Annual", factor: 1 }, { label: "6 months", factor: 0.6 }], payoutLabel: "Reimbursement up to sum insured", payoutPctOfSI: 100 },
  },
];

const Cr = (v: number) => `₹${v.toFixed(1)} Cr`;
const STANCE_COLOR: Record<string, string> = { Conservative: "#1C3687", Moderate: "#00875a", Aggressive: "#ED1B2F" };

export default function MarketOpportunityClient() {
  const [scenario, setScenario] = useState<Stance>("Moderate");
  const [idx, setIdx] = useState(0);
  const seg = SEGMENTS[idx];
  const sc = SCENARIOS[scenario];
  const [capturePct, setCapturePct] = useState(sc.capture);
  const [activeProduct, setActiveProduct] = useState<ViralProduct | null>(null);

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
              <button
                key={p.name}
                onClick={() => setActiveProduct(p)}
                className="text-left rounded-xl border border-[var(--border)] p-3.5 hover:border-navy hover:shadow-soft transition group"
              >
                <div className="flex items-center gap-2">
                  <span className="text-[18px]">{p.icon}</span>
                  <span className="text-[13px] font-bold text-navy">{p.name}</span>
                  <span className="ml-auto text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-gold/15 text-gold">World-first</span>
                </div>
                <div className="text-[12px] italic text-ink mt-1.5 leading-snug">{p.hook}</div>
                <p className="text-[11.5px] text-ink-muted mt-1.5 leading-snug">{p.how}</p>
                <div className="flex items-center justify-between mt-2 pt-2 border-t border-[var(--border)]">
                  <span className="text-[10px] text-ink-subtle">Target: <span className="font-semibold text-navy">{p.target}</span></span>
                  <span className="text-[10.5px] font-bold text-navy group-hover:underline">View details & premium →</span>
                </div>
                <div className="text-[10px] text-edgreen font-semibold mt-1 leading-snug">★ {p.first}</div>
              </button>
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

      {activeProduct && <ProductModal product={activeProduct} onClose={() => setActiveProduct(null)} />}
    </div>
  );
}

function ProductModal({ product: p, onClose }: { product: ViralProduct; onClose: () => void }) {
  const c = p.calc;
  const [si, setSi] = useState(c.defaultSI);
  const [tierIdx, setTierIdx] = useState(1 % c.tiers.length);
  const [periodIdx, setPeriodIdx] = useState(0);

  const quote = useMemo(() => {
    const tier = c.tiers[tierIdx] ?? c.tiers[0];
    const period = c.periods[periodIdx] ?? c.periods[0];
    const riskPremium = (si * c.baseRatePct) / 100 * tier.mult * period.factor;
    const expenseLoad = riskPremium * 0.15; // distribution + admin + tech
    const marginLoad = riskPremium * 0.1; // profit + contingency
    const netPremium = riskPremium + expenseLoad + marginLoad;
    const gst = netPremium * 0.18;
    const gross = netPremium + gst;
    const payout = (si * c.payoutPctOfSI) / 100;
    return { riskPremium, expenseLoad, marginLoad, netPremium, gst, gross, payout, tier, period };
  }, [si, tierIdx, periodIdx, c]);

  const INR = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")}`;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 overflow-y-auto" onClick={onClose}>
      <div
        className="bg-white rounded-[16px] shadow-deep w-full max-w-3xl my-6 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-start gap-3" style={{ background: "linear-gradient(135deg, rgba(28,54,135,0.05), rgba(214,137,16,0.06))" }}>
          <span className="text-[26px] leading-none">{p.icon}</span>
          <div className="flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-serif text-[18px] font-bold text-navy">{p.name}</h3>
              <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-gold/15 text-gold">World-first</span>
            </div>
            <div className="text-[12.5px] italic text-ink mt-0.5">{p.hook}</div>
            <div className="text-[10.5px] text-ink-subtle mt-1">{p.structure} · Target: <span className="font-semibold text-navy">{p.target}</span></div>
          </div>
          <button onClick={onClose} className="text-ink-subtle hover:text-navy text-[20px] leading-none px-1">✕</button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-[12.5px] text-ink-muted leading-snug">{p.how}</p>

          {/* What happens after you launch */}
          <div>
            <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle mb-2">What happens after you launch it</div>
            <ol className="space-y-1.5">
              {p.steps.map((s, i) => (
                <li key={i} className="flex gap-2.5 text-[12px] text-ink-muted leading-snug">
                  <span className="flex-shrink-0 w-5 h-5 rounded-full bg-navy text-white text-[10px] font-bold flex items-center justify-center">{i + 1}</span>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
          </div>

          {/* Underwriter's view */}
          <div className="rounded-xl border border-[var(--border)] p-3.5">
            <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle mb-2">Underwriter's view</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
              <UwRow label="Perils covered" value={p.uw.perils} />
              <UwRow label="Trigger" value={p.uw.trigger} />
              <UwRow label="Key exclusions" value={p.uw.exclusions} />
              <UwRow label="Data source" value={p.uw.data} />
              <UwRow label="Capacity / reinsurance" value={p.uw.capacity} />
              <UwRow label="Expected loss ratio" value={`~${c.expectedLossRatio}% (illustrative)`} />
            </div>
          </div>

          {/* Premium calculator */}
          <div className="rounded-xl border border-navy/20 bg-navy/[0.03] p-4">
            <div className="flex items-center gap-2 mb-3">
              <span className="text-[13px] font-bold text-navy">Premium calculator</span>
              <span className="text-[10px] text-ink-subtle">underwriter's indicative quote</span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Inputs */}
              <div className="space-y-3">
                <div>
                  <div className="flex items-center justify-between text-[11px] font-semibold text-ink-muted mb-1">
                    <span>{c.siLabel}</span>
                    <span className="font-mono text-navy">{INR(si)} {c.siUnit !== "₹" ? c.siUnit.replace("₹", "") : ""}</span>
                  </div>
                  <input type="range" min={c.min} max={c.max} step={c.step} value={si} onChange={(e) => setSi(Number(e.target.value))} className="w-full accent-navy" />
                  <div className="flex justify-between text-[9.5px] text-ink-subtle"><span>{INR(c.min)}</span><span>{INR(c.max)}</span></div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-ink-muted mb-1">Risk tier</div>
                  <div className="flex flex-wrap gap-1.5">
                    {c.tiers.map((t, i) => (
                      <button key={t.label} onClick={() => setTierIdx(i)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${i === tierIdx ? "bg-navy text-white border-navy" : "bg-white text-ink-muted border-[var(--border)] hover:border-navy"}`}>
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
                {c.periods.length > 1 && (
                  <div>
                    <div className="text-[11px] font-semibold text-ink-muted mb-1">Cover period</div>
                    <div className="flex flex-wrap gap-1.5">
                      {c.periods.map((pd, i) => (
                        <button key={pd.label} onClick={() => setPeriodIdx(i)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${i === periodIdx ? "bg-navy text-white border-navy" : "bg-white text-ink-muted border-[var(--border)] hover:border-navy"}`}>
                          {pd.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Output */}
              <div className="rounded-lg bg-white border border-[var(--border)] p-3.5">
                <div className="text-[10px] uppercase tracking-wider font-bold text-ink-subtle">Indicative annual premium</div>
                <div className="font-mono text-[30px] font-bold text-navy leading-tight">{INR(quote.gross)}</div>
                <div className="text-[10px] text-ink-subtle mb-2">incl. 18% GST · {quote.tier.label}{c.periods.length > 1 ? ` · ${quote.period.label}` : ""}</div>
                <div className="space-y-1 text-[11.5px] border-t border-[var(--border)] pt-2">
                  <QRow label="Risk premium" value={INR(quote.riskPremium)} />
                  <QRow label="Expense loading (15%)" value={INR(quote.expenseLoad)} />
                  <QRow label="Margin & contingency (10%)" value={INR(quote.marginLoad)} />
                  <QRow label="Net premium" value={INR(quote.netPremium)} bold />
                  <QRow label="GST (18%)" value={INR(quote.gst)} />
                  <QRow label="Gross payable" value={INR(quote.gross)} bold />
                </div>
                <div className="mt-2 pt-2 border-t border-[var(--border)] text-[11px] text-ink-muted">
                  {c.payoutLabel}: <b className="text-edgreen">{INR(quote.payout)}</b>
                </div>
              </div>
            </div>
            <p className="text-[10px] text-ink-subtle mt-3 leading-snug">
              Indicative only. Risk premium = sum insured × base rate ({c.baseRatePct}%/yr) × tier × period, plus standard expense and margin loadings and 18% GST. Final pricing requires reinsurer capacity, experience data and IRDAI product approval.
            </p>
          </div>

          <div className="text-[10px] text-edgreen font-semibold">★ {p.first}</div>
        </div>
      </div>
    </div>
  );
}

function UwRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[9.5px] uppercase tracking-wider font-bold text-ink-subtle">{label}</div>
      <div className="text-[11.5px] text-ink-muted leading-snug">{value}</div>
    </div>
  );
}

function QRow({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between ${bold ? "font-bold text-ink" : "text-ink-muted"}`}>
      <span>{label}</span>
      <span className="font-mono">{value}</span>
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
