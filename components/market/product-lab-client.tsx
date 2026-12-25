"use client";

import { useMemo, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";

/* ============================================================================
 * Product Lab — world-first covers built to go viral.
 * Moved out of Market Opportunity into its own sub-page. Self-contained:
 * the viral-product catalogue, the detail modal and its premium calculator.
 * Concepts for the pipeline — each needs reinsurer capacity + IRDAI approval.
 * ========================================================================== */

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
  {
    icon: "✈️", name: "Flight-Delay Dost", hook: "“My flight was 3 hours late — the payout landed before I did.”",
    how: "Parametric flight-delay cover linked to your PNR: if the flight is delayed beyond the trigger, it auto-pays to your UPI — no claim form, no boarding-pass photos.",
    target: "Travel & Mobility", first: "First one-tap, PNR-linked parametric flight-delay payout at consumer scale in India.",
    structure: "Parametric travel · PNR-linked delay index · auto-settled",
    steps: [
      "Traveller links the PNR at or after booking and picks a cover amount.",
      "A delay threshold (e.g. 2 hours) is set and priced for that route instantly.",
      "Flight status is read live from the aviation data feed on the day.",
      "A delay beyond the threshold auto-credits the payout within hours — no claim.",
      "If the flight is on time the cover simply lapses, fully index-based.",
    ],
    uw: { perils: "Trip disruption from flight delay or cancellation", trigger: "Departure/arrival delay beyond the agreed threshold on the insured PNR", exclusions: "Voluntary rebooking, missed connection due to the traveller, delays already announced at purchase", data: "Airline / aviation status feed", capacity: "Parametric reinsurance; per-PNR caps" },
    calc: { siLabel: "Trip cover amount", siUnit: "₹", min: 2000, max: 200000, step: 1000, defaultSI: 20000, baseRatePct: 6, expectedLossRatio: 60, tiers: [{ label: "Domestic", mult: 0.8 }, { label: "International", mult: 1.2 }, { label: "Red-eye / monsoon", mult: 1.5 }], periods: [{ label: "Single trip", factor: 1 }, { label: "Round trip", factor: 1.7 }, { label: "Annual multi-trip", factor: 6 }], payoutLabel: "Payout per qualifying delay", payoutPctOfSI: 100 },
  },
  {
    icon: "🤝", name: "Brand-Deal Default", hook: "“The brand ghosted my invoice — insurance paid me.”",
    how: "Receivables protection for creators: if a brand fails to pay for a completed, contracted sponsorship within terms, we advance the agreed fee and chase recovery.",
    target: "Creator Economy", first: "World-first receivables cover for creator brand-deal non-payment.",
    structure: "Trade-credit style indemnity · contracted deals · advance + recovery",
    steps: [
      "Creator registers the signed brand contract and deliverables.",
      "Cover is priced on the deal value and the brand's credit risk.",
      "Deliverables are completed and the invoice is raised.",
      "Non-payment past the agreed terms triggers a validated claim.",
      "The insurer advances the fee and pursues recovery from the brand.",
    ],
    uw: { perils: "Non-payment of a completed, contracted creator brand deal", trigger: "Invoice unpaid beyond agreed terms with proof of delivery", exclusions: "Disputed deliverables, related-party brands, cash deals, pre-known insolvency", data: "Signed contract, delivery proof, brand credit signals", capacity: "Trade-credit treaty; per-brand & aggregate limits" },
    calc: { siLabel: "Deal value insured", siUnit: "₹", min: 10000, max: 2000000, step: 10000, defaultSI: 200000, baseRatePct: 5, expectedLossRatio: 55, tiers: [{ label: "Blue-chip brand", mult: 0.7 }, { label: "Mid brand", mult: 1.0 }, { label: "New / unrated brand", mult: 1.5 }], periods: [{ label: "Single deal", factor: 1 }, { label: "Quarterly deals", factor: 2.5 }, { label: "Annual", factor: 6 }], payoutLabel: "Advance on a defaulted deal", payoutPctOfSI: 90 },
  },
  {
    icon: "🔌", name: "Power-Cut Payout", hook: "“The grid went down for 8 hours — my shop still got paid.”",
    how: "Parametric outage cover for small shops, clinics and work-from-home pros: if grid power at your pin-code is out beyond the trigger, a per-hour benefit covers lost income and spoilage.",
    target: "SME Embedded", first: "First consumer/SME parametric grid-outage income cover in India.",
    structure: "Parametric outage · DISCOM / smart-meter index · per-hour benefit",
    steps: [
      "Enrol the location and a daily benefit for lost income or spoilage.",
      "An outage threshold is set for the mapped feeder / pin-code.",
      "Grid status is read from the DISCOM feed or a smart-meter IoT signal.",
      "An outage beyond the threshold accrues a per-hour benefit automatically.",
      "Benefits batch-settle weekly — no claim form, a seasonal cap limits exposure.",
    ],
    uw: { perils: "Lost income or spoilage from an extended grid outage", trigger: "Measured outage beyond threshold hours at the mapped feeder", exclusions: "Self-disconnection, notified scheduled maintenance, fully generator-backed loads", data: "DISCOM outage feed / smart-meter IoT", capacity: "Parametric treaty; seasonal aggregate cap" },
    calc: { siLabel: "Daily income / spoilage cover", siUnit: "₹/day", min: 500, max: 50000, step: 500, defaultSI: 5000, baseRatePct: 7, expectedLossRatio: 62, tiers: [{ label: "Stable grid", mult: 0.7 }, { label: "Average", mult: 1.0 }, { label: "Outage-prone", mult: 1.6 }], periods: [{ label: "Annual", factor: 1 }, { label: "6 months", factor: 0.6 }, { label: "Summer peak", factor: 0.5 }], payoutLabel: "Benefit per qualifying outage day", payoutPctOfSI: 100 },
  },
  {
    icon: "📱", name: "Screen-Crack 60s", hook: "“Cracked my phone at lunch — new screen booked by 1 pm.”",
    how: "Instant gadget-damage micro-cover embedded at purchase: a crack or liquid damage triggers a cashless repair booked in minutes, with AI photo-triage and no paperwork.",
    target: "Gadget & Embedded", first: "60-second cashless screen-repair cover, embedded right at checkout.",
    structure: "Embedded gadget indemnity · cashless repair network · instant booking",
    steps: [
      "Cover is attached at device checkout for a small monthly premium.",
      "Damage is reported in-app with a guided photo of the device.",
      "AI triage validates the crack / liquid damage against the IMEI on file.",
      "A cashless repair is auto-booked at the nearest partner workshop.",
      "Repeat-claim and resale-fraud patterns are screened to control abuse.",
    ],
    uw: { perils: "Accidental screen or liquid damage to the insured device", trigger: "Reported damage with photo validation against the registered IMEI", exclusions: "Theft, pre-existing damage, unauthorised repairs, cosmetic wear", data: "Device IMEI, purchase proof, damage photos", capacity: "Affinity treaty; per-device annual cap" },
    calc: { siLabel: "Device value insured", siUnit: "₹", min: 8000, max: 200000, step: 1000, defaultSI: 40000, baseRatePct: 8, expectedLossRatio: 65, tiers: [{ label: "Budget phone", mult: 0.8 }, { label: "Flagship", mult: 1.2 }, { label: "Foldable / premium", mult: 1.6 }], periods: [{ label: "Annual", factor: 1 }, { label: "2-year", factor: 1.8 }], payoutLabel: "Repair / replacement up to value", payoutPctOfSI: 100 },
  },
  {
    icon: "🛂", name: "Visa-Refusal Refund", hook: "“My visa got rejected — my fees didn't vanish with it.”",
    how: "Study-abroad protection: if your student visa is refused after you've paid tuition deposits or application fees, we refund the non-recoverable amounts.",
    target: "Study-Abroad & Edtech", first: "First consumer visa-refusal fee-refund cover for Indian students.",
    structure: "Fee-refund indemnity · visa-decision trigger · non-recoverable basis",
    steps: [
      "Student registers the offer, deposits paid and the visa application.",
      "Cover is priced on the amount at risk and the route's refusal rate.",
      "The official visa decision is issued by the consulate.",
      "A refusal triggers a claim, filed with the official refusal notice.",
      "Validated non-recoverable tuition and application fees are refunded.",
    ],
    uw: { perils: "Loss of non-recoverable tuition / application fees on visa refusal", trigger: "Official student-visa refusal for the insured application", exclusions: "Misrepresentation, incomplete or withdrawn applications, recoverable deposits", data: "Offer letter, fee receipts, official visa decision", capacity: "Specialty treaty; per-application caps" },
    calc: { siLabel: "Non-recoverable fees", siUnit: "₹", min: 50000, max: 3000000, step: 50000, defaultSI: 500000, baseRatePct: 5, expectedLossRatio: 55, tiers: [{ label: "Low-refusal country", mult: 0.8 }, { label: "Standard route", mult: 1.0 }, { label: "High-refusal route", mult: 1.5 }], periods: [{ label: "Per application", factor: 1 }, { label: "Two applications", factor: 1.7 }], payoutLabel: "Refund of non-recoverable fees", payoutPctOfSI: 100 },
  },
  {
    icon: "📄", name: "Offer Rescue", hook: "“My offer got revoked a week before joining — a cushion landed instead.”",
    how: "Offer-protection for fresh graduates and job-switchers: if a written job offer is revoked before your join date (not for cause), it pays a monthly bridging income while you re-search.",
    target: "Early Careers", first: "First job-offer-revocation income bridge in India.",
    structure: "Fixed-benefit income bridge · offer-revocation trigger",
    steps: [
      "Candidate registers the signed offer letter and the join date.",
      "Cover is priced on the notice window and the employer's stability.",
      "A pre-joining revocation that is not for cause triggers a claim.",
      "The official revocation notice validates it; misconduct is screened out.",
      "A monthly bridge benefit pays for up to the chosen number of months.",
    ],
    uw: { perils: "Income gap from a revoked pre-joining job offer", trigger: "Written revocation before the join date, not for misconduct or failed checks", exclusions: "Resignation, revocation for cause / background-check failure, verbal offers", data: "Signed offer letter, official revocation notice", capacity: "Fixed-benefit treaty; waiting period" },
    calc: { siLabel: "Monthly bridge benefit", siUnit: "₹/mo", min: 15000, max: 300000, step: 5000, defaultSI: 50000, baseRatePct: 4, expectedLossRatio: 55, tiers: [{ label: "Established employer", mult: 0.8 }, { label: "Startup", mult: 1.2 }, { label: "Early-stage / unfunded", mult: 1.6 }], periods: [{ label: "3-month bridge", factor: 1 }, { label: "6-month bridge", factor: 1.8 }], payoutLabel: "Monthly bridge paid on revocation", payoutPctOfSI: 100 },
  },
  {
    icon: "🤖", name: "Model-Drift Cover", hook: "“Our AI quietly got worse — the fix was already paid for.”",
    how: "Performance insurance for AI/ML products: if a deployed model's live accuracy drifts below the agreed SLA (continuously monitored), it funds retraining, rollback and remediation costs.",
    target: "Deep-tech & SME", first: "World-first parametric cover for AI model-accuracy drift.",
    structure: "Parametric tech cover · monitored accuracy SLA · remediation benefit",
    steps: [
      "The team connects a read-only monitoring hook that logs live model accuracy / drift metrics.",
      "A baseline accuracy and an SLA floor (e.g. −8% drift) are agreed and priced.",
      "Metrics are sampled continuously against a held-out / feedback signal.",
      "A sustained breach of the SLA floor (not from a self-pushed bad release) triggers a claim.",
      "The benefit funds retraining, rollback and remediation up to the sum insured.",
    ],
    uw: { perils: "Business loss from degraded ML-model performance in production", trigger: "Sustained accuracy drift below the agreed SLA floor on the monitored metric", exclusions: "Self-inflicted bad deploys, data-contract breaches, unmonitored models, pre-known drift", data: "Model monitoring metrics, baseline evaluation set", capacity: "Specialty tech treaty; per-model & annual caps" },
    calc: { siLabel: "Remediation sum insured", siUnit: "₹", min: 100000, max: 10000000, step: 100000, defaultSI: 1000000, baseRatePct: 4, expectedLossRatio: 55, tiers: [{ label: "Stable / low-stakes", mult: 0.8 }, { label: "Production SaaS", mult: 1.1 }, { label: "High-stakes (credit/health)", mult: 1.6 }], periods: [{ label: "Annual", factor: 1 }, { label: "6 months", factor: 0.6 }], payoutLabel: "Remediation funded per valid drift", payoutPctOfSI: 100 },
  },
  {
    icon: "🛵", name: "Charge-Gap Cover", hook: "“No charger for miles — the cab home was on them.”",
    how: "Parametric EV cover: if public charging on your route / pin-code is down or unavailable beyond a trigger while your battery is low, it pays a tow or alternate-transport benefit.",
    target: "Mobility & EV", first: "First parametric EV charging-availability cover.",
    structure: "Parametric mobility · charger-uptime index · alternate-transport benefit",
    steps: [
      "EV owner enrols the vehicle and home / work pin-codes and picks a benefit.",
      "Charger-network uptime for the mapped area is set as the index.",
      "A low-battery event plus a measured charger outage beyond the trigger fires a claim.",
      "The benefit funds a tow or alternate transport, auto-credited to UPI.",
      "A monthly cap on qualifying events controls exposure.",
    ],
    uw: { perils: "Stranding cost from unavailable public EV charging", trigger: "Measured charger-network outage beyond threshold at the mapped area during a low-battery event", exclusions: "Home-charging neglect, private chargers, rural no-coverage zones declared at inception", data: "Charging-network status API, vehicle telematics (opt-in)", capacity: "Parametric mobility treaty; monthly event cap" },
    calc: { siLabel: "Alternate-transport benefit", siUnit: "₹", min: 1000, max: 50000, step: 1000, defaultSI: 8000, baseRatePct: 6, expectedLossRatio: 60, tiers: [{ label: "Metro (dense chargers)", mult: 0.8 }, { label: "Tier-2 city", mult: 1.1 }, { label: "Highway / sparse", mult: 1.6 }], periods: [{ label: "Annual", factor: 1 }, { label: "6 months", factor: 0.6 }], payoutLabel: "Benefit per qualifying stranding", payoutPctOfSI: 100 },
  },
  {
    icon: "🧊", name: "Cold-Chain Keeper", hook: "“The fridge failed overnight — the spoiled stock was covered by breakfast.”",
    how: "IoT parametric cover for small pharmacies, clinics and food vendors: if cold-storage temperature breaches the safe band (sensor-verified), it auto-pays for spoiled stock.",
    target: "SME Embedded / Pharma", first: "First IoT-sensor parametric spoilage cover for micro cold-chains.",
    structure: "Parametric IoT cover · temperature-band index · spoilage benefit",
    steps: [
      "A low-cost IoT temperature sensor is paired to the fridge / cold-room and the stock value set.",
      "A safe temperature band and breach-duration trigger are agreed and priced.",
      "The sensor streams temperature; a sustained breach is detected automatically.",
      "A verified breach auto-pays the spoilage benefit — no surveyor, no claim form.",
      "Tamper and sensor-disconnect patterns are flagged to control fraud.",
    ],
    uw: { perils: "Stock spoilage from a cold-chain temperature excursion", trigger: "Sensor-verified temperature outside the safe band beyond the breach duration", exclusions: "Sensor tampering / disconnection, power self-disconnection, over-stated stock value", data: "IoT temperature telemetry, declared stock value", capacity: "Affinity IoT treaty; per-event & annual caps" },
    calc: { siLabel: "Stock value insured", siUnit: "₹", min: 10000, max: 1000000, step: 10000, defaultSI: 100000, baseRatePct: 7, expectedLossRatio: 62, tiers: [{ label: "Backup-powered", mult: 0.7 }, { label: "Standard", mult: 1.0 }, { label: "Outage-prone area", mult: 1.5 }], periods: [{ label: "Annual", factor: 1 }, { label: "Summer peak", factor: 0.5 }], payoutLabel: "Spoilage paid per valid breach", payoutPctOfSI: 100 },
  },
  {
    icon: "🤰", name: "NICU Nights", hook: "“Our newborn needed the NICU — one worry was already handled.”",
    how: "Fixed-benefit parametric cover: if a newborn is admitted to the NICU, it pays a daily cash benefit for lost work and care — on the admission record, no bills to itemise.",
    target: "Family & Health", first: "First parametric NICU-admission cash benefit in India.",
    structure: "Fixed-benefit parametric · NICU-admission trigger · per-day cash",
    steps: [
      "Parent enrols during pregnancy and selects a daily benefit (a waiting period applies).",
      "Cover activates for the defined post-birth window.",
      "A NICU admission of the newborn triggers the claim on the hospital record.",
      "A per-day cash benefit pays for the admitted days up to the cap.",
      "The benefit is fixed and disclosed up front — no itemised bills.",
    ],
    uw: { perils: "Income loss & care cost from a newborn NICU admission", trigger: "Verified NICU admission of the insured newborn within the cover window", exclusions: "Pre-known complications at inception, elective admissions, outside the window", data: "Hospital admission / NICU record", capacity: "Fixed-benefit health treaty; waiting period + day cap" },
    calc: { siLabel: "Daily NICU benefit", siUnit: "₹/day", min: 1000, max: 25000, step: 1000, defaultSI: 5000, baseRatePct: 5, expectedLossRatio: 58, tiers: [{ label: "Low-risk pregnancy", mult: 0.8 }, { label: "Standard", mult: 1.0 }, { label: "High-risk / multiples", mult: 1.4 }], periods: [{ label: "Full-term cover", factor: 1 }], payoutLabel: "Cash per NICU day", payoutPctOfSI: 100 },
  },
  {
    icon: "🪪", name: "Gig-Rating Rescue", hook: "“One fake review got me suspended — the income gap didn't.”",
    how: "Income bridge for gig workers: if a platform wrongly drops your rating or suspends you over a disputed / fraudulent review, it pays a daily benefit while your appeal is heard.",
    target: "Gig & Platform Workers", first: "World-first income cover for disputed gig-rating suspensions.",
    structure: "Fixed-benefit income bridge · suspension / appeal trigger",
    steps: [
      "Worker links their platform profile (read-only) and sets a daily benefit.",
      "A baseline rating and active-earning status are recorded.",
      "A suspension or rating drop tied to a disputed / fraudulent review opens a claim.",
      "The daily bridge benefit pays while the platform appeal is pending.",
      "It stops on reinstatement or at the day cap; genuine-cause actions are excluded.",
    ],
    uw: { perils: "Income loss from a disputed platform rating drop or suspension", trigger: "Suspension / rating action under a disputed or fraudulent review, with appeal filed", exclusions: "Genuine-cause suspensions, policy violations, fraud by the worker, voluntary breaks", data: "Platform profile status, appeal reference, review metadata", capacity: "Fixed-benefit treaty; day cap + waiting period" },
    calc: { siLabel: "Daily bridge benefit", siUnit: "₹/day", min: 300, max: 5000, step: 100, defaultSI: 1000, baseRatePct: 6, expectedLossRatio: 60, tiers: [{ label: "Multi-platform", mult: 0.8 }, { label: "Single platform", mult: 1.1 }, { label: "New / low-rating", mult: 1.4 }], periods: [{ label: "Annual", factor: 1 }, { label: "6 months", factor: 0.6 }], payoutLabel: "Benefit per suspension day", payoutPctOfSI: 100 },
  },
  {
    icon: "🌫️", name: "AQI Shield", hook: "“The air turned toxic — the purifier and the clinic were already paid for.”",
    how: "Parametric air-quality cover: if your city's AQI stays in the hazardous band beyond a trigger number of days, it auto-pays toward air purifiers, medication and, at extremes, relocation for respiratory-vulnerable members.",
    target: "Senior & Elder Care / Family", first: "First consumer parametric cover indexed to sustained hazardous air quality.",
    structure: "Parametric health-shield · city AQI index · tiered day trigger",
    steps: [
      "Family enrols vulnerable members and sets a benefit and home pin-code.",
      "A hazardous-AQI threshold (e.g. AQI > 400) and a day-count trigger are set for the season.",
      "The city AQI index is read daily from the reference monitoring grid.",
      "Once hazardous days cross the trigger, the benefit auto-credits — no claim form.",
      "A seasonal cap limits aggregate payouts; station outages fall back to the grid.",
    ],
    uw: { perils: "Health & protection costs from sustained hazardous air quality", trigger: "City AQI above the hazardous threshold for the agreed number of days", exclusions: "Opted-out AC-only households, days below threshold, station-outage days (grid fallback)", data: "CPCB / licensed AQI monitoring grid", capacity: "Aggregate-capped parametric treaty; seasonal day limit" },
    calc: { siLabel: "Seasonal benefit", siUnit: "₹", min: 10000, max: 300000, step: 10000, defaultSI: 50000, baseRatePct: 7, expectedLossRatio: 60, tiers: [{ label: "Clean-air city", mult: 0.6 }, { label: "Moderate-AQI city", mult: 1.0 }, { label: "Severe-AQI metro", mult: 1.7 }], periods: [{ label: "Winter season (120d)", factor: 1 }, { label: "Peak smog (60d)", factor: 0.65 }], payoutLabel: "Benefit once the day trigger is crossed", payoutPctOfSI: 100 },
  },
  {
    icon: "🌱", name: "Fertility Forward", hook: "“The cycle didn't work — but the next one was already funded.”",
    how: "A fixed-benefit cover for assisted fertility: on a medically confirmed failed IVF/IUI cycle, it pays a set benefit toward the next attempt — removing the all-or-nothing cost cliff.",
    target: "Women & Femtech Health", first: "World-first per-cycle failure benefit for assisted fertility in India.",
    structure: "Fixed-benefit health cover · per-cycle failure trigger · lump-sum",
    steps: [
      "Member enrols before treatment and selects the per-cycle benefit, after a waiting period.",
      "Each insured cycle is registered with the treating clinic.",
      "A medically confirmed cycle failure (no clinical pregnancy) opens a claim.",
      "The clinic record validates it; the fixed benefit pays toward the next cycle.",
      "A cycle cap and waiting period control anti-selection; a success ends the cover.",
    ],
    uw: { perils: "Financial loss on a failed assisted-fertility cycle", trigger: "Clinically confirmed unsuccessful IVF/IUI cycle at a registered clinic", exclusions: "Pre-enrolment ongoing cycles, non-registered clinics, elective discontinuation", data: "ART clinic cycle records, registry reference", capacity: "Fixed-benefit treaty; cycle cap + waiting period" },
    calc: { siLabel: "Benefit per failed cycle", siUnit: "₹", min: 50000, max: 500000, step: 25000, defaultSI: 150000, baseRatePct: 12, expectedLossRatio: 65, tiers: [{ label: "Under 32", mult: 0.8 }, { label: "32–37", mult: 1.1 }, { label: "38+", mult: 1.5 }], periods: [{ label: "3-cycle plan", factor: 1 }, { label: "Single cycle", factor: 0.4 }], payoutLabel: "Benefit on each failed cycle", payoutPctOfSI: 100 },
  },
  {
    icon: "🌾", name: "Harvest Price Guard", hook: "“Prices crashed at harvest — the floor held.”",
    how: "Parametric price cover for farmers: if the mandi price of the insured crop at harvest falls below an agreed floor, it auto-pays the shortfall per quintal — no yield survey.",
    target: "Climate & Parametric Agri", first: "First consumer-grade parametric price-floor cover tied to live mandi indices.",
    structure: "Parametric price-floor · mandi index · per-quintal shortfall",
    steps: [
      "Farmer picks the crop, quintals and the harvest-window mandi, and sets a price floor.",
      "The floor is priced against the historical mandi-index volatility.",
      "At harvest the reference mandi price is read from the published index.",
      "If it closes below the floor, the per-quintal shortfall auto-credits — no survey.",
      "Basis risk is managed via mandi selection; the floor is disclosed up front.",
    ],
    uw: { perils: "Income loss from a harvest-time crop price crash", trigger: "Reference mandi price below the agreed floor in the harvest window", exclusions: "Quality rejection, off-index mandis, post-harvest storage losses", data: "Agmarknet / licensed mandi price index", capacity: "Parametric price treaty; basis risk via mandi mapping" },
    calc: { siLabel: "Cover (floor × quintals)", siUnit: "₹", min: 20000, max: 1000000, step: 20000, defaultSI: 200000, baseRatePct: 10, expectedLossRatio: 65, tiers: [{ label: "Stable-price crop", mult: 0.7 }, { label: "Normal", mult: 1.0 }, { label: "Volatile crop", mult: 1.6 }], periods: [{ label: "One harvest", factor: 1 }, { label: "Two seasons", factor: 1.7 }], payoutLabel: "Shortfall paid if below the floor", payoutPctOfSI: 100 },
  },
  {
    icon: "🍷", name: "Vault & Vino", hook: "“The cellar failed overnight — the collection was covered to the bottle.”",
    how: "Premium cover for fine wine, art and collectibles with IoT-monitored storage: an auto-logged temperature/humidity breach, theft or transit damage pays against an agreed valuation — concierge-handled.",
    target: "Retail / HNW", first: "First IoT-parametric collectibles cover for Indian HNW collectors.",
    structure: "Agreed-value indemnity · IoT environment trigger · concierge claims",
    steps: [
      "Collector schedules the collection at agreed valuations and fits the IoT storage sensor.",
      "Safe temperature/humidity bands and transit-cover terms are set.",
      "An auto-logged environmental breach, theft or transit damage opens a claim.",
      "Sensor logs and a valuer validate it; agreed-value indemnity pays, concierge-handled.",
      "Periodic re-valuation keeps the schedule current; under-maintained storage is excluded.",
    ],
    uw: { perils: "Loss/damage to insured collectibles from environment breach, theft or transit", trigger: "IoT-logged out-of-band storage event, theft report or transit damage", exclusions: "Gradual wear, undocumented items, sensor tampering, unscheduled pieces", data: "IoT storage telemetry, valuation certificates, security logs", capacity: "Specialty fine-art treaty; agreed-value schedule" },
    calc: { siLabel: "Agreed collection value", siUnit: "₹", min: 500000, max: 50000000, step: 500000, defaultSI: 5000000, baseRatePct: 1.5, expectedLossRatio: 45, tiers: [{ label: "Home cellar / display", mult: 1.0 }, { label: "Shared storage", mult: 0.85 }, { label: "Frequent transit", mult: 1.4 }], periods: [{ label: "Annual", factor: 1 }, { label: "6 months", factor: 0.6 }], payoutLabel: "Agreed-value indemnity on a valid loss", payoutPctOfSI: 100 },
  },
];

/* How each cover reaches people — distribution channel, embedding partner and the
   viral loop that makes it spread. Keyed by product name. */
const GTM: Record<string, { reach: string; partner: string; loop: string }> = {
  "Streak Shield": { reach: "In-app offer inside creator-payout dashboards & MCNs", partner: "Creator platforms, MCNs, payout fintechs", loop: "Protected creators post their “still got paid” moment" },
  "Scam-Back 24h": { reach: "Embedded at checkout inside UPI / pay apps", partner: "PSPs, pay-apps & bank partners", loop: "Each fast refund becomes a trust story in family groups" },
  "Rain-or-Refund": { reach: "One-tap add-on at event & travel booking", partner: "Ticketing, wedding & travel platforms", loop: "“Payout before the guests left” screenshots spread" },
  "Exam Guardian": { reach: "Sold via coaching institutes & edtech at enrolment", partner: "Coaching chains, exam-prep edtech", loop: "Parent WhatsApp groups around exam season" },
  "Heatwave Halt": { reach: "Employer / platform-sponsored worker enrolment", partner: "Gig platforms, unions, CSR programmes", loop: "Weekly auto-credits seen by peers on the same site" },
  "Deepfake Defense": { reach: "Bundled with creator tools & talent agencies", partner: "Creator SaaS, talent agencies, brand networks", loop: "Public “insurance fixed it” takedown wins" },
  "Ghosted Cover": { reach: "Add-on at wedding-vendor & venue booking", partner: "Wedding marketplaces, venues, planners", loop: "Relief stories shared across family networks" },
  "Pet-Parent Peace": { reach: "Sold via vet clinics, pet apps & QR tags", partner: "Vet chains, pet e-commerce, pet apps", loop: "Reunion stories go viral organically" },
  "Flight-Delay Dost": { reach: "One-tap add-on at flight booking / OTA", partner: "OTAs, airlines, travel cards", loop: "“Payout landed before I did” posts" },
  "Brand-Deal Default": { reach: "Inside creator invoicing & deal-management tools", partner: "Creator fintech, influencer platforms", loop: "“Paid when the brand ghosted” testimonials" },
  "Power-Cut Payout": { reach: "Embedded via DISCOM apps & SME neobanks", partner: "DISCOMs, smart-meter IoT, SME banks", loop: "Shopkeeper word-of-mouth in market clusters" },
  "Screen-Crack 60s": { reach: "Attached at device checkout, online & in-store", partner: "Device brands, retailers, repair networks", loop: "“Repaired by 1 pm” repair clips" },
  "Visa-Refusal Refund": { reach: "Sold via study-abroad consultants & edtech", partner: "Overseas-ed consultants, edtech, forex", loop: "Student community & counsellor referrals" },
  "Offer Rescue": { reach: "Bundled in job portals & campus placement cells", partner: "Job boards, campus placement, upskilling", loop: "Early-career peer & alumni groups" },
  "Model-Drift Cover": { reach: "Sold via MLOps / cloud marketplaces to AI teams", partner: "MLOps vendors, cloud marketplaces, VCs", loop: "Dev-community case studies & founder networks" },
  "Charge-Gap Cover": { reach: "Embedded in EV apps & at vehicle purchase", partner: "EV OEMs, charging networks, mobility apps", loop: "EV-owner forums sharing “the cab home was covered”" },
  "Cold-Chain Keeper": { reach: "Bundled with the IoT sensor via distributors", partner: "IoT sensor makers, pharma & FMCG distributors", loop: "Vendor clusters that saw spoilage paid" },
  "NICU Nights": { reach: "Sold via maternity hospitals & parenting apps", partner: "Maternity chains, parenting apps, gynae networks", loop: "New-parent communities & hospital referrals" },
  "Gig-Rating Rescue": { reach: "Platform / union-sponsored worker enrolment", partner: "Gig platforms, driver & rider unions", loop: "Worker groups sharing “bridge paid during appeal”" },
  "AQI Shield": { reach: "Sold via family-health & air-purifier apps at smog season", partner: "Air-purifier brands, health apps, RWAs", loop: "Family groups sharing “the clinic was already paid”" },
  "Fertility Forward": { reach: "Offered via fertility clinics & femtech apps at consultation", partner: "ART clinic chains, femtech apps, gynae networks", loop: "Support communities sharing “the next cycle was funded”" },
  "Harvest Price Guard": { reach: "Sold via FPOs, agri-input dealers & agri-fintech apps", partner: "FPOs, input dealers, agri-fintech, mandis", loop: "Village & FPO word-of-mouth after a floor pays out" },
  "Vault & Vino": { reach: "Offered via private banks, auction houses & storage vaults", partner: "Private banks, auction houses, IoT vault providers", loop: "Collector-circle referrals after a concierge claim" },
};

export default function ProductLabClient() {
  const [activeProduct, setActiveProduct] = useState<ViralProduct | null>(null);
  return (
    <div className="space-y-4">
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
                  <span className="ml-auto text-[11px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-gold/15 text-gold">World-first</span>
                </div>
                <div className="text-[12px] italic text-ink mt-1.5 leading-snug">{p.hook}</div>
                <p className="text-[11.5px] text-ink-muted mt-1.5 leading-snug">{p.how}</p>
                <div className="flex items-center justify-between mt-2 pt-2 border-t border-[var(--border)]">
                  <span className="text-[11px] text-ink-subtle">Target: <span className="font-semibold text-navy">{p.target}</span></span>
                  <span className="text-[11px] font-bold text-navy group-hover:underline">View details & premium →</span>
                </div>
                <div className="text-[11px] text-edgreen font-semibold mt-1 leading-snug">★ {p.first}</div>
                {GTM[p.name] && (
                  <div className="text-[11px] text-ink-subtle mt-1 leading-snug">📣 Reach: <span className="text-ink-muted">{GTM[p.name].reach}</span></div>
                )}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-ink-muted mt-3 leading-snug">
            Concepts for the pipeline — each would need reinsurer capacity and IRDAI product approval before launch. The viral edge is the <b>trigger</b> (parametric, instant, no claim form) and the <b>story</b> (shareable payouts). As a broker, Edme can co-design these with insurers under a Design / Run / Service model and own the distribution.
          </p>
        </CardBody>
      </Card>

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
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto" onClick={onClose}>
      <div
        className="bg-[rgb(var(--surface-rgb))] border border-[var(--border)] rounded-[16px] shadow-deep w-full max-w-3xl my-6 overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-start gap-3" style={{ background: "linear-gradient(135deg, rgb(var(--navy-rgb) / 0.05), rgb(var(--gold-rgb) / 0.06))" }}>
          <span className="text-[26px] leading-none">{p.icon}</span>
          <div className="flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-serif text-[18px] font-bold text-navy">{p.name}</h3>
              <span className="text-[11px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-gold/15 text-gold">World-first</span>
            </div>
            <div className="text-[12.5px] italic text-ink mt-0.5">{p.hook}</div>
            <div className="text-[11px] text-ink-subtle mt-1">{p.structure} · Target: <span className="font-semibold text-navy">{p.target}</span></div>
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
                  <span className="flex-shrink-0 w-5 h-5 rounded-full bg-navy text-white text-[11px] font-bold flex items-center justify-center">{i + 1}</span>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
          </div>

          {/* How it reaches people — go-to-market */}
          {GTM[p.name] && (
            <div className="rounded-xl border border-gold/25 bg-gold/[0.05] p-3.5">
              <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle mb-2">How it reaches people — go-to-market</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-2">
                <GtmRow icon="📣" label="Primary channel" value={GTM[p.name].reach} />
                <GtmRow icon="🤝" label="Embedding partners" value={GTM[p.name].partner} />
                <GtmRow icon="🔁" label="Viral loop" value={GTM[p.name].loop} />
              </div>
              <p className="text-[11px] text-ink-subtle mt-2.5 leading-snug">
                Edme's edge is distribution: co-design the cover with an insurer under a Design / Run / Service model, then embed it at the exact moment of need through these partners — the parametric payout is the marketing.
              </p>
            </div>
          )}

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
              <span className="text-[11px] text-ink-subtle">underwriter's indicative quote</span>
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
                  <div className="flex justify-between text-[11px] text-ink-subtle"><span>{INR(c.min)}</span><span>{INR(c.max)}</span></div>
                </div>
                <div>
                  <div className="text-[11px] font-semibold text-ink-muted mb-1">Risk tier</div>
                  <div className="flex flex-wrap gap-1.5">
                    {c.tiers.map((t, i) => (
                      <button key={t.label} onClick={() => setTierIdx(i)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${i === tierIdx ? "bg-navy text-white border-navy" : "bg-card text-ink-muted border-[var(--border)] hover:border-navy"}`}>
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
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${i === periodIdx ? "bg-navy text-white border-navy" : "bg-card text-ink-muted border-[var(--border)] hover:border-navy"}`}>
                          {pd.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Output */}
              <div className="rounded-lg bg-card border border-[var(--border)] p-3.5">
                <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle">Indicative annual premium</div>
                <div className="font-mono text-[30px] font-bold text-navy leading-tight">{INR(quote.gross)}</div>
                <div className="text-[11px] text-ink-subtle mb-2">incl. 18% GST · {quote.tier.label}{c.periods.length > 1 ? ` · ${quote.period.label}` : ""}</div>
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
            <p className="text-[11px] text-ink-subtle mt-3 leading-snug">
              Indicative only. Risk premium = sum insured × base rate ({c.baseRatePct}%/yr) × tier × period, plus standard expense and margin loadings and 18% GST. Final pricing requires reinsurer capacity, experience data and IRDAI product approval.
            </p>
          </div>

          <div className="text-[11px] text-edgreen font-semibold">★ {p.first}</div>
        </div>
      </div>
    </div>
  );
}

function GtmRow({ icon, label, value }: { icon: string; label: string; value: string }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle flex items-center gap-1">
        <span>{icon}</span>
        {label}
      </div>
      <div className="text-[11.5px] text-ink-muted leading-snug mt-0.5">{value}</div>
    </div>
  );
}

function UwRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle">{label}</div>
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
