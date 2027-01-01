"use client";

import { createContext, Fragment, useContext, useMemo, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import OpportunityGeo from "@/components/market/opportunity-geo";
import { HEAD, Note, Untapped } from "@/components/market/parts";
import type { SegEcon } from "@/lib/sales/geo";
import Choice, { pickCard } from "@/components/ui/choice";
import Popup from "@/components/ui/popup";
import Range from "@/components/ui/range";
import Stat, { Figure, Stats } from "@/components/ui/stat";
import { cn } from "@/lib/utils";

export type Stance = "Conservative" | "Moderate" | "Ambitious";

type Strategy = {
  beachhead: string; // where to start
  channel: string; // how to distribute
  product: string; // what to sell / structure
  pricing: string; // pricing model
  partners: string; // who to partner with
  moat: string; // how to defend the position
  moves: string[]; // first 3 concrete moves
  kpis: string[]; // what to measure
};
export type Segment = {
  name: string; scope: string; pool: number; brokPct: number; costPct: number;
  stance: Stance; trend: string; white?: boolean; strategy: Strategy;
};

// Target segments — illustrative addressable pools (₹ Cr), typical broker
// economics and the market trend. Figures are planning estimates, not advice.
// white:true = white-space in India (not yet meaningfully targeted by insurers).
export const SEGMENTS: Segment[] = [
  { name: "Creator Economy", scope: "Income, legal, identity & scam cover for monetised creators, founders & freelancers.", pool: 2500, brokPct: 12, costPct: 45, stance: "Ambitious", trend: "~20L monetised creators; BCG sees 2–2.5M by 2025. Membership-wrapped covers, day-one onboarding.",
    strategy: { beachhead: "Mid-tier creators (10k–500k followers) on 1–2 platforms where monetisation is active.", channel: "Embed at the creator-tool / MCN / payout-platform layer; day-one opt-in at onboarding.", product: "Membership-wrapped bundle: income protection + cyber/scam + gadget + legal/takedown.", pricing: "Low monthly subscription scaling with insured income; annual loyalty discount.", partners: "Creator agencies (MCNs), payout fintechs, gear retailers, platform partner programs.", moat: "Own the embedded placement + claims-experience data rivals cannot see.", moves: ["Sign one MCN / payout platform as an anchor distribution partner.", "Launch income protection as the lead product, with gadget and cyber as optional covers.", "Seed reunion/payout stories for organic creator-to-creator referral."], kpis: ["Attach rate at onboarding", "Blended brokerage %", "12-month retention"] } },
  { name: "Gig & Platform Workers", scope: "Accident & micro-health for delivery, mobility and platform fleets.", pool: 1800, brokPct: 10, costPct: 40, stance: "Moderate", trend: "High volume / low ticket; embedded at worker onboarding, paid per active week.",
    strategy: { beachhead: "One large delivery/mobility platform's active-rider base in metros.", channel: "Platform-sponsored / payroll-deducted; auto-enrol at worker onboarding.", product: "Pay-per-active-week accident + micro-health + daily-income top-up.", pricing: "Per-active-week micro-premium; platform co-funds a base tier.", partners: "Aggregator platforms, fleet operators, NBFC payout rails.", moat: "Integration into the platform's active-worker data = pricing & low-cost servicing edge.", moves: ["Win one platform MOU with auto-enrol.", "Automate weekly billing off active-status API.", "Add heat and strike income benefits as optional covers."], kpis: ["Active-worker penetration", "Loss ratio", "Cost per policy serviced"] } },
  { name: "EV & Rooftop Solar", scope: "Battery & asset warranty and parametric cover for EV and solar.", pool: 3200, brokPct: 11.5, costPct: 42, stance: "Ambitious", trend: "Grows with EV & solar adoption; parametric, no-claim-form service.",
    strategy: { beachhead: "EV OEM / solar EPC point-of-sale in high-adoption states.", channel: "Embedded at vehicle/panel purchase & financing; dealer & installer network.", product: "Battery-degradation & asset warranty + parametric generation-shortfall cover.", pricing: "One-time embedded premium financed with the asset; annual renewal tail.", partners: "EV OEMs, solar EPCs, battery makers, green-loan NBFCs.", moat: "OEM/EPC exclusivity + telematics/generation data for parametric pricing.", moves: ["Sign 2 EV OEMs or solar EPCs for POS attach.", "Launch generation-shortfall parametric with a reinsurer.", "Bundle with green financing so that cover is included in the loan."], kpis: ["POS attach rate", "Parametric basis risk", "Renewal conversion"] } },
  { name: "SME Embedded", scope: "At-checkout covers inside SME & marketplace journeys (API-first).", pool: 4000, brokPct: 12.5, costPct: 38, stance: "Moderate", trend: "Embedded insurance scaling via APIs; sold inside a brand's journey.",
    strategy: { beachhead: "One vertical SaaS / marketplace with a large SME base (e.g. logistics, retail).", channel: "API-first embed inside the partner's checkout / dashboard.", product: "Contextual covers: shop/stock, liability, credit, cyber — sold inside the journey.", pricing: "Usage / transaction-linked premium; revenue-share with the platform.", partners: "Vertical SaaS, B2B marketplaces, ONDC players, SME neobanks.", moat: "Deep API integration + the platform's transaction data as underwriting signal.", moves: ["Ship a drop-in insurance API + partner revenue-share.", "Land one anchor platform per quarter.", "Instrument contextual triggers for in-journey offers."], kpis: ["Partners live", "In-journey conversion", "Premium per partner"] } },
  { name: "Specialty / Parametric", scope: "Trip, shipment, event & weather parametric programs, reinsurer-backed.", pool: 1500, brokPct: 15, costPct: 48, stance: "Ambitious", trend: "Design / Run / Service model; strongest brokerage %, higher cost-to-serve.",
    strategy: { beachhead: "A single well-understood index (weather or shipment delay) with clean data.", channel: "Direct to programme sponsors + embedded in travel/logistics platforms.", product: "Design/Run/Service parametric programmes with a reinsurer on capacity.", pricing: "Programme fee + brokerage; pay-per-event consumer SKUs.", partners: "Reinsurers, weather/data providers, travel & logistics platforms.", moat: "Programme design IP + reinsurer relationships + settlement-data flywheel.", moves: ["Stand up one flagship index programme end-to-end.", "Lock a reinsurer capacity line.", "Package a consumer one-tap SKU on top."], kpis: ["Programmes live", "Basis risk", "Brokerage % captured"] } },
  { name: "Distributor-AI", scope: "AI-efficient distribution for dealers, brokers & corporate agents.", pool: 5000, brokPct: 8, costPct: 35, stance: "Conservative", trend: "IRDAI commission-cap proposals push cost-efficient, tech-led distribution.",
    strategy: { beachhead: "Edme's own book + a cluster of sub-brokers/corporate agents to digitise.", channel: "AI-assisted quoting/servicing portal for the distribution network.", product: "Tech-led distribution stack: AI onboarding, quote, renewal, claim intake.", pricing: "Thin brokerage at scale; SaaS/platform fee from onboarded distributors.", partners: "Sub-brokers, corporate agents, POSPs, insurer APIs.", moat: "Lowest cost-to-serve per policy — defensible once caps compress margins.", moves: ["Automate onboarding + renewals to cut cost per policy.", "Onboard a cohort of sub-brokers onto the portal.", "Keep humans only on approvals & complex claims."], kpis: ["Cost per policy", "Policies per FTE", "Distributor NPS"] } },
  // --- Targeted niches ---
  { name: "Cyber & UPI Scam", scope: "Instant micro-cover for UPI/phishing fraud, individual & SME cyber, data-breach liability.", pool: 2200, brokPct: 13, costPct: 40, stance: "Ambitious", trend: "UPI fraud at record highs; 24-hour provisional payout embedded in payment apps offers an early-mover advantage.",
    strategy: { beachhead: "One large pay-app / neobank user base in fraud-heavy geographies.", channel: "Embedded at the payment layer; opt-in micro-cover at checkout.", product: "Scam-Back 24h provisional payout + SME cyber + data-breach liability.", pricing: "Tiny monthly micro-premium; per-incident caps to control severity.", partners: "UPI apps, neobanks, cyber-cell/complaint rails, fraud-scoring vendors.", moat: "Point-of-payment placement + fraud-signal data for fast, controlled payouts.", moves: ["Integrate one pay-app with 24h provisional payout.", "Stand up fraud-scoring + complaint-reference validation.", "Add SME cyber as an upsell."], kpis: ["Attach at checkout", "Fraud loss ratio", "Clawback recovery rate"] } },
  { name: "Senior & Elder Care", scope: "OPD-led health, home-nursing, fall & critical-illness cover for 60+ and their adult children.", pool: 3500, brokPct: 11, costPct: 46, stance: "Moderate", trend: "Ageing India + NRI children paying for parents; subscription home-care wrap.",
    strategy: { beachhead: "NRI children buying for parents + urban 55+ via eldercare platforms.", channel: "D2C + eldercare/home-health platforms; NRI-targeted digital.", product: "OPD + home-nursing + fall/critical-illness wrapped in a care subscription.", pricing: "Monthly care subscription; family/parent-pack pricing.", partners: "Home-healthcare providers, diagnostic chains, eldercare startups.", moat: "Care-service bundle + relationship with the paying adult child.", moves: ["Bundle cover into an eldercare subscription.", "Run NRI-targeted parent-cover campaigns.", "Tie-up home-nursing & diagnostics for service."], kpis: ["Family-pack attach", "Renewal", "Care-service NPS"] } },
  { name: "Climate & Parametric Agri", scope: "Rainfall, heat & yield-index cover for farmers, FPOs and agri-supply chains.", pool: 2800, brokPct: 12, costPct: 50, stance: "Ambitious", trend: "Weather volatility + govt push; index triggers auto-pay, no surveyor, reinsurer-backed.",
    strategy: { beachhead: "FPOs and agri-input/agri-fintech supply chains in volatile-weather districts.", channel: "Aggregate via FPOs, agri-input dealers, agri-lenders — not farmer-by-farmer.", product: "Rainfall/heat/yield index cover with auto-pay, no surveyor.", pricing: "Season-priced index premium; often lender/government co-funded.", partners: "FPOs, agri-fintechs, weather-data, reinsurers, state schemes.", moat: "District-level index design + aggregator relationships lower acquisition cost.", moves: ["Partner 2–3 FPOs / agri-lenders for aggregation.", "Design district indices with a reinsurer.", "Automate index settlement to UPI."], kpis: ["Farmers covered via aggregators", "Basis risk", "Acquisition cost"] } },
  { name: "Pet & Companion Animal", scope: "Pet health, surgery, third-party liability and lost-pet reunion cover.", pool: 900, brokPct: 14, costPct: 44, stance: "Moderate", trend: "Rising urban pet ownership; high attach via vet clinics & pet-commerce, strong brokerage %.",
    strategy: { beachhead: "Urban metro pet-parents via vet clinics & pet e-commerce.", channel: "Attach at vet visit & pet-commerce checkout; QR-tag onboarding.", product: "Pet health + surgery + third-party liability + lost-pet reunion module.", pricing: "Annual by age/breed tier; multi-pet & young-pet discounts.", partners: "Vet-clinic chains, pet-commerce, microchip/QR registries.", moat: "Vet-network + reunion mechanics drive organic, shareable acquisition.", moves: ["Sign vet-chain & pet-commerce attach partners.", "Launch QR lost-pet reunion as the hook.", "Build a cashless vet-network."], kpis: ["Attach at vet/checkout", "Reunion-driven referrals", "Loss ratio"] } },
  { name: "Women & Femtech Health", scope: "Maternity, fertility, screening & women-specific critical-illness, sold D2C.", pool: 1600, brokPct: 12.5, costPct: 43, stance: "Moderate", trend: "Under-served; femtech apps as embedded distribution; loyalty + repeat premium.",
    strategy: { beachhead: "Femtech app users + employer women-benefit programs.", channel: "Embedded in femtech apps + employer group benefits.", product: "Maternity, fertility/IVF, screening & women-specific critical illness.", pricing: "D2C annual + employer group; life-stage upgrade path.", partners: "Femtech apps, fertility clinics, employers, diagnostics.", moat: "Life-stage data + trusted femtech placement = repeat, loyal premium.", moves: ["Embed in 1–2 femtech apps.", "Launch a fertility/IVF SKU with clinics.", "Add employer women-benefit packages."], kpis: ["App attach", "Life-stage upsell", "Retention"] } },
  { name: "Drone & Commercial UAV", scope: "Hull, third-party & payload cover for commercial drones, agri-spray & logistics UAVs.", pool: 700, brokPct: 16, costPct: 47, stance: "Conservative", trend: "DGCA-regulated growth; niche, highest brokerage %, specialist underwriting.",
    strategy: { beachhead: "DGCA-licensed commercial operators (agri-spray, survey, logistics).", channel: "Direct to operators + drone-OEM / pilot-training tie-ups.", product: "Hull + third-party liability + payload, per-flight or fleet.", pricing: "Fleet annual + per-flight microburst for occasional operators.", partners: "Drone OEMs, DGCA training schools, logistics pilots.", moat: "Specialist underwriting + operator telematics in a thin-competition niche.", moves: ["Sign drone-OEM & training-school referral tie-ups.", "Offer per-flight cover via app.", "Build operator risk-scoring."], kpis: ["Operators covered", "Per-flight uptake", "Niche brokerage %"] } },
  // --- White space: not yet meaningfully targeted in India ---
  { name: "Space & NewSpace", white: true, scope: "Launch, satellite in-orbit, ground-station & payload cover for India's private space sector.", pool: 400, brokPct: 18, costPct: 50, stance: "Conservative", trend: "IN-SPACe opened space to private players; almost no domestic space-insurance capability yet.",
    strategy: { beachhead: "Funded NewSpace startups (launch, satellite, ground systems) in the IN-SPACe ecosystem.", channel: "Direct enterprise + global reinsurer/space-market placement.", product: "Pre-launch, launch, in-orbit & third-party liability placed into the global space market.", pricing: "Programme/placement brokerage on large sums insured.", partners: "IN-SPACe, ISRO ecosystem, global space reinsurers, satellite OEMs.", moat: "First domestic broker to build space-underwriting & global placement capability.", moves: ["Build a space-risk desk + global reinsurer relationships.", "Win 2–3 funded NewSpace accounts.", "Co-create India's first local space wordings."], kpis: ["Accounts placed", "Capacity secured", "Brokerage per placement"] } },
  { name: "Mental Health & Wellness", white: true, scope: "Teletherapy, OPD psychiatry, counselling & employer EAP cover — rarely insured in India.", pool: 1200, brokPct: 13, costPct: 45, stance: "Moderate", trend: "Fast-growing need; most policies still exclude or under-cover mental health despite IRDAI's parity push.",
    strategy: { beachhead: "Employers (EAP) + urban youth via teletherapy platforms.", channel: "Employer group benefits + embedded in mental-health apps.", product: "OPD therapy + teletherapy sessions + crisis & psychiatric cover.", pricing: "Per-employee EAP + D2C session-pack subscriptions.", partners: "Teletherapy platforms, EAP providers, HR-tech, hospitals.", moat: "Provider network + de-stigmatised, parity-compliant design first to market.", moves: ["Launch an employer EAP SKU.", "Embed session cover in a teletherapy app.", "Build a vetted counsellor network."], kpis: ["Employers signed", "Session utilisation", "Renewal"] } },
  { name: "Migrant & Blue-Collar", white: true, scope: "Portable accident, health & income micro-cover for interstate migrant and construction workers.", pool: 2600, brokPct: 10, costPct: 44, stance: "Ambitious", trend: "Huge, mobile, largely uninsured workforce; portability across states is the unsolved problem.",
    strategy: { beachhead: "Contractors / construction & factory employers with large migrant workforces.", channel: "Employer / contractor-sponsored + labour-union & welfare-board tie-ups.", product: "Portable accident + micro-health + income top-up that follows the worker across states.", pricing: "Employer-funded base + low worker top-up; per-active-month billing.", partners: "Contractors, labour unions, state welfare boards, NBFC rails.", moat: "Portability engine + employer relationships in a market no one has cracked.", moves: ["Sign 2–3 large contractors for sponsored cover.", "Build the cross-state portability + Aadhaar-light KYC.", "Tie into welfare-board schemes."], kpis: ["Workers covered", "Portability retention", "Cost per policy"] } },
  { name: "Green Hydrogen & BESS", white: true, scope: "Construction, equipment & business-interruption cover for green-hydrogen and battery-storage projects.", pool: 1500, brokPct: 13, costPct: 46, stance: "Ambitious", trend: "National Green Hydrogen Mission + grid-scale storage boom; new tech with almost no tailored cover yet.",
    strategy: { beachhead: "Funded green-H2 / grid-scale BESS projects reaching financial close.", channel: "Direct to developers & EPCs; placed with reinsurers on new-tech risk.", product: "CAR/EAR construction, equipment breakdown, BI and performance warranty.", pricing: "Project-value brokerage; multi-year programme fees.", partners: "Renewable developers, EPCs, equipment OEMs, green lenders, reinsurers.", moat: "Early new-tech underwriting data + lender-required placement position.", moves: ["Build a green-tech risk engineering capability.", "Win 2–3 project placements at financial close.", "Partner green lenders who mandate cover."], kpis: ["Projects placed", "Sum insured", "Lender tie-ups"] } },
  { name: "Cold Chain & Perishables", white: true, scope: "Spoilage & parametric temperature-breach cover for agri, pharma and food cold chains.", pool: 1100, brokPct: 14, costPct: 47, stance: "Moderate", trend: "Cold-chain expanding fast (pharma, quick-commerce, agri-export); spoilage is largely self-insured today.",
    strategy: { beachhead: "Pharma & food cold-chain operators and quick-commerce dark stores.", channel: "Embedded via cold-chain IoT/logistics platforms.", product: "Parametric temperature-breach + spoilage + transit cover, IoT-triggered.", pricing: "Per-shipment / per-reefer; volume programme pricing.", partners: "Cold-chain logistics, IoT sensor vendors, pharma & food exporters.", moat: "IoT sensor-data integration enables instant, low-dispute parametric payouts.", moves: ["Integrate with a cold-chain IoT platform.", "Launch per-shipment temperature-breach cover.", "Sign pharma/food export anchors."], kpis: ["Shipments covered", "Sensor-triggered claim ratio", "Dispute rate"] } },
  { name: "Study-Abroad & Edtech", white: true, scope: "Tuition-fee protection, overseas student health & visa-refusal cover for Indian students abroad.", pool: 1800, brokPct: 12, costPct: 41, stance: "Ambitious", trend: "Huge study-abroad outflow; travel is covered but tuition-loss, visa-refusal and dropout risk are not.",
    strategy: { beachhead: "Study-abroad consultancies & education-loan NBFCs at the application stage.", channel: "Embedded at consultancy / loan disbursal; D2C via edtech.", product: "Tuition-fee protection + visa-refusal refund + overseas student health.", pricing: "One-time embedded premium on fees/loan; FX-linked sums insured.", partners: "Study-abroad consultancies, education-loan NBFCs, universities, edtech.", moat: "Point-of-application placement + loan integration before travel cover is even bought.", moves: ["Embed with top study-abroad consultancies & loan NBFCs.", "Launch visa-refusal fee-refund SKU.", "Bundle overseas student health."], kpis: ["Attach at application/loan", "Brokerage per student", "Claim ratio"] } },
  { name: "Esports & Gaming", white: true, scope: "Tournament, team, streamer & gaming-gear cover for India's competitive gaming scene.", pool: 500, brokPct: 15, costPct: 48, stance: "Conservative", trend: "Fast-growing esports & gaming economy with prize pools and pro teams — no tailored insurance exists.",
    strategy: { beachhead: "Pro teams, tournament organisers and top streamers.", channel: "Direct to orgs/organisers + embedded via gaming platforms & gear retailers.", product: "Event-cancellation, prize-indemnity, team/player and gear cover.", pricing: "Per-event programme + annual team/streamer packages.", partners: "Esports orgs, tournament organisers, gaming platforms, gear brands.", moat: "First-mover niche underwriting + community credibility.", moves: ["Insure 1–2 flagship tournaments.", "Launch streamer gear + income packs.", "Partner a gaming platform for embed."], kpis: ["Events/teams covered", "Niche brokerage %", "Renewals"] } },
  { name: "Semiconductor & Deep-Tech Fabs", white: true, scope: "Construction, equipment-breakdown & business-interruption cover for India's new fabs & deep-tech plants.", pool: 900, brokPct: 16, costPct: 49, stance: "Conservative", trend: "India Semiconductor Mission is funding fabs & ATMP plants; ultra-specialist risk with no local capability.",
    strategy: { beachhead: "Fab / ATMP / deep-tech manufacturing projects under the Semiconductor Mission.", channel: "Direct enterprise + global specialty-market placement.", product: "CAR/EAR, high-value equipment breakdown, BI and contamination cover.", pricing: "Large-programme brokerage; multi-year construction-to-operation cover.", partners: "Fab developers, equipment OEMs, global specialty reinsurers, lenders.", moat: "Specialist semiconductor risk-engineering + global capacity access first in India.", moves: ["Build a high-tech manufacturing risk desk.", "Win a fab/ATMP construction placement.", "Secure global specialty capacity lines."], kpis: ["Projects placed", "Sum insured", "Capacity secured"] } },
];

// Extra, punchier strategy layer per segment — the bold bet, the urgency and
// the concrete win condition. Surfaced in the go-to-market modal to make the
// playbook more impactful. (Planning narrative, not advice.)
const PLAYBOOK_EXTRA: Record<string, { bigBet: string; whyNow: string; win: string }> = {
  "Creator Economy": { bigBet: "Become the default insurer embedded in every creator payout in India.", whyNow: "Monetised creators are doubling; none have income or scam protection built for them yet.", win: "1 anchor payout/MCN platform live + 25k creators insured in 12 months." },
  "Gig & Platform Workers": { bigBet: "Own the active-worker insurance rail that every delivery & mobility platform plugs into.", whyNow: "Platforms face rising pressure (and regulation) to protect gig workers now.", win: "1 platform MOU with auto-enrol + weekly API billing live in 12 months." },
  "EV & Rooftop Solar": { bigBet: "Attach cover to every EV and solar asset at the point of sale before rivals wake up.", whyNow: "EV + rooftop-solar sales are compounding; warranty/parametric cover is still an afterthought.", win: "2 OEM/EPC POS tie-ups + a live generation-shortfall parametric in 12 months." },
  "SME Embedded": { bigBet: "Be the drop-in insurance API inside India's SME software stack.", whyNow: "ONDC + vertical SaaS are racing to monetise their SME base — insurance is the obvious attach.", win: "3 anchor platforms live with in-journey cover + revenue-share in 12 months." },
  "Specialty / Parametric": { bigBet: "Run India's highest-brokerage specialty programmes end-to-end (Design/Run/Service).", whyNow: "Reinsurers want Indian parametric distribution; clean-data indices are finally available.", win: "1 flagship index programme + locked reinsurer capacity line in 12 months." },
  "Distributor-AI": { bigBet: "Have the lowest cost-to-serve per policy in the market when commission caps bite.", whyNow: "IRDAI commission caps will reduce the viability of high-cost distribution and favour technology-led models.", win: "Sub-broker cohort onboarded + cost-per-policy halved in 12 months." },
  "Cyber & UPI Scam": { bigBet: "Pay India's UPI-fraud victims within 24 hours, establishing a national position at the payment layer.", whyNow: "UPI fraud is at a record high and a policy priority; the first embedded payout will hold a strong position.", win: "1 pay-app/neobank integration + fraud-scoring live in 12 months." },
  "Senior & Elder Care": { bigBet: "Own the parent-cover relationship with India's NRI children paying from abroad.", whyNow: "Ageing India + NRI remittance-for-care is a fast, underserved wave.", win: "Eldercare subscription bundle + NRI campaign funnel live in 12 months." },
  "Climate & Parametric Agri": { bigBet: "Settle farmer weather claims to UPI with zero surveyors, at FPO scale.", whyNow: "Weather volatility + government push make index cover inevitable — aggregators are forming now.", win: "2–3 FPO/agri-lender tie-ups + district indices live in 12 months." },
  "Pet & Companion Animal": { bigBet: "Use the lost-pet recovery service to build demand for mainstream pet cover.", whyNow: "Urban pet ownership is booming; attach via vets is wide open and high-margin.", win: "Vet-chain + pet-commerce attach + QR reunion live in 12 months." },
  "Women & Femtech Health": { bigBet: "Become the life-stage insurer women actually trust, via femtech & employers.", whyNow: "Women's health is structurally under-insured; femtech gives trusted distribution now.", win: "1–2 femtech embeds + a fertility SKU + employer packs in 12 months." },
  "Drone & Commercial UAV": { bigBet: "Be the specialist drone insurer in a near-empty, high-brokerage niche.", whyNow: "DGCA-regulated commercial drone ops are scaling with almost no tailored cover.", win: "OEM/training referrals + per-flight app cover live in 12 months." },
  "Space & NewSpace": { bigBet: "Build India's first domestic space-insurance capability and own the category.", whyNow: "IN-SPACe opened space to private players — zero local broking capability exists yet.", win: "Space-risk desk + 2–3 funded NewSpace accounts placed in 12 months." },
  "Mental Health & Wellness": { bigBet: "Make mental-health cover a standard, parity-compliant benefit employers buy.", whyNow: "Demand is exploding and IRDAI mandates parity — yet policies still exclude it.", win: "Employer EAP SKU + 1 teletherapy embed + counsellor network in 12 months." },
  "Migrant & Blue-Collar": { bigBet: "Solve cross-state portability no one has cracked for 100M+ migrant workers.", whyNow: "A massive, mobile, uninsured workforce with rising employer & welfare-board mandates.", win: "2–3 large contractors sponsored + portability engine live in 12 months." },
  "Green Hydrogen & BESS": { bigBet: "Be the lender-mandated broker on every green-hydrogen & grid-storage project.", whyNow: "The National Green Hydrogen Mission and growth in BESS create new technology risks without tailored cover.", win: "Green-tech risk desk + 2–3 project placements at financial close in 12 months." },
  "Cold Chain & Perishables": { bigBet: "Turn IoT temperature data into instant, no-dispute spoilage payouts.", whyNow: "Cold chain is expanding fast (pharma, quick-commerce) while spoilage stays self-insured.", win: "1 cold-chain IoT integration + per-shipment cover + anchors in 12 months." },
  "Study-Abroad & Edtech": { bigBet: "Capture the student at loan/application stage — before travel cover is even bought.", whyNow: "Record study-abroad outflow; tuition-loss & visa-refusal risk is completely uncovered.", win: "Top consultancies + loan NBFCs embedded + visa-refusal SKU in 12 months." },
  "Esports & Gaming": { bigBet: "Be the first and only insurer of India's competitive gaming economy.", whyNow: "Prize pools, pro teams and events are scaling with no tailored insurance at all.", win: "1–2 flagship tournaments insured + streamer/gear packs in 12 months." },
  "Semiconductor & Deep-Tech Fabs": { bigBet: "Build the specialist fab-risk desk that every Semiconductor Mission project must use.", whyNow: "India is funding fabs & ATMP plants now — ultra-specialist risk with no local capability.", win: "High-tech risk desk + 1 fab/ATMP placement + global capacity in 12 months." },
};

// Entry strategy presets. capture = default share of the pool pursued;
// costMult scales cost-to-serve (buy share = spend more); years = time to scale.
const SCENARIOS: Record<Stance, { capture: number; costMult: number; years: number; blurb: string; play: string }> = {
  Conservative: { capture: 2, costMult: 0.9, years: 4, blurb: "Protect margin. Enter only where brokerage is high and cost to serve is low. Self-funded and low risk.", play: "Pilot 1–2 segments, keep opex lean, prove unit economics before scaling." },
  Moderate: { capture: 4, costMult: 1.0, years: 3, blurb: "Balanced growth. Standard cost to serve and steady capture across selected segments.", play: "Operate three to four segments in parallel and reinvest profit in the strongest." },
  Ambitious: { capture: 7, costMult: 1.25, years: 2, blurb: "Rapid share growth. Invest ahead of revenue in distribution, technology and brand, with lower near-term margin.", play: "Prioritise the largest premium pools and invest ahead of competitors before commission caps take effect." },
};
const STANCE_ORDER: Stance[] = ["Conservative", "Moderate", "Ambitious"];

// Map a capture % back to the matching strategy (midpoints between the
// 2% / 4% / 7% defaults) so dragging the slider auto-selects the stance.
function stanceForCapture(pct: number): Stance {
  if (pct <= 3) return "Conservative";
  if (pct <= 5.5) return "Moderate";
  return "Ambitious";
}

const Cr = (v: number) => `₹${v.toFixed(1)} Cr`;
// Large-number variant with thousands separators (e.g. ₹44,300 Cr).
const CrBig = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")} Cr`;

// P&L for one segment at a given capture % and cost multiplier.
function segPnl(s: Segment, capturePct: number, costMult: number) {
  const premium = (s.pool * capturePct) / 100;
  const brokerage = (premium * s.brokPct) / 100;
  const cost = (brokerage * s.costPct * costMult) / 100;
  const profit = brokerage - cost;
  const margin = brokerage > 0 ? (profit / brokerage) * 100 : 0;
  return { premium, brokerage, cost, profit, margin };
}

const MAX_POOL = Math.max(...SEGMENTS.map((s) => s.pool));

type Base = { brokerage: number; profit: number; label: string };
const BaseContext = createContext<Base>({ brokerage: 0, profit: 0, label: "" });

export default function MarketOpportunityClient({ base }: { base: Base }) {
  return <BaseContext.Provider value={base}><Opportunity /></BaseContext.Provider>;
}

function Opportunity() {
  const base = useContext(BaseContext);
  const [scenario, setScenario] = useState<Stance>("Moderate");
  const [idx, setIdx] = useState(0);
  const seg = SEGMENTS[idx];
  const sc = SCENARIOS[scenario];
  const [capturePct, setCapturePct] = useState(sc.capture);
  const [strategyOpen, setStrategyOpen] = useState(false);
  const [onlyWhite, setOnlyWhite] = useState(false); // markets table filter
  const [openRow, setOpenRow] = useState<string | null>(null); // expanded P&L row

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
  const calc = useMemo(() => segPnl(seg, capturePct, sc.costMult), [seg, capturePct, sc.costMult]);

  // Company trajectory — where we land if we attack THIS market at this strategy.
  const traj = useMemo(() => {
    const newBrokerage = base.brokerage + calc.brokerage;
    const newProfit = base.profit + calc.profit;
    const growthPct = base.brokerage > 0 ? (calc.brokerage / base.brokerage) * 100 : 0;
    return { newBrokerage, newProfit, growthPct };
  }, [calc]);

  // Whole target book run at the CURRENT capture slider (auto-updates on drag).
  const portfolio = useMemo(() => {
    let pool = 0, whitePool = 0, whiteCount = 0, premium = 0, brokerage = 0, cost = 0;
    for (const s of SEGMENTS) {
      pool += s.pool;
      if (s.white) { whitePool += s.pool; whiteCount++; }
      const pl = segPnl(s, capturePct, sc.costMult);
      premium += pl.premium;
      brokerage += pl.brokerage;
      cost += pl.cost;
    }
    const profit = brokerage - cost;
    const margin = brokerage > 0 ? (profit / brokerage) * 100 : 0;
    const combined = base.brokerage + brokerage;
    const multiple = base.brokerage > 0 ? combined / base.brokerage : 1;
    return { pool, whitePool, whiteCount, premium, brokerage, cost, profit, margin, combined, multiple };
  }, [capturePct, sc.costMult]);

  // Per-market economics for the geography map (distributed across states).
  const geoRows = useMemo<SegEcon[]>(
    () =>
      SEGMENTS.map((s) => {
        const pl = segPnl(s, capturePct, sc.costMult);
        return { name: s.name, pool: s.pool, white: s.white, revenue: pl.brokerage, cost: pl.cost, profit: pl.profit };
      }),
    [capturePct, sc.costMult]
  );

  // Rows for the markets table — each segment's P&L at the current strategy,
  // ranked by addressable pool, optionally filtered to untapped (white-space).
  const rows = useMemo(() => {
    return SEGMENTS
      .map((s, i) => ({ s, i, pnl: segPnl(s, capturePct, sc.costMult) }))
      .filter((r) => (onlyWhite ? r.s.white : true))
      .sort((a, b) => b.s.pool - a.s.pool);
  }, [capturePct, sc.costMult, onlyWhite]);

  return (
    <div className="space-y-4">
      {/* Entry strategy selector */}
      <Card>
        <CardHeader title="Entry Strategy and Level of Investment" tag={{ label: scenario }} />
        <CardBody>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
            {STANCE_ORDER.map((k) => {
              const s = SCENARIOS[k];
              return (
                <button key={k} type="button" aria-pressed={scenario === k} onClick={() => pickScenario(k)} className={pickCard(scenario === k)}>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-[14px] font-semibold text-ink">{k}</span>
                    <span className="whitespace-nowrap font-mono text-[12.5px] font-semibold text-ink-muted">{s.capture}% capture</span>
                  </div>
                  <p className="mt-1.5 text-[12.5px] leading-snug text-ink-muted">{s.blurb}</p>
                  <p className="mt-2 text-[12.5px] text-ink-subtle">Cost-to-serve ×{s.costMult.toFixed(2)} · scales in ~{s.years} yrs</p>
                </button>
              );
            })}
          </div>
          <p className="mt-4 text-[12.5px] leading-snug text-ink-muted"><span className="font-semibold text-ink">Approach:</span> {sc.play}</p>
        </CardBody>
      </Card>

      {/* Total market opportunity — slider-reactive overall P&L across all targets */}
      <Card>
        <CardHeader
          title="Total Market Opportunity — all targets combined"
          tag={{ label: `${scenario} · ${capturePct}%` }}
          right={<span className="text-[12.5px] text-ink-subtle">auto-updates with the capture slider</span>}
        />
        <CardBody>
          <Stats inset>
            <Stat big label="Total addressable market" value={CrBig(portfolio.pool)} sub={`${SEGMENTS.length} target markets`} />
            <Stat big label="Untapped market size" value={CrBig(portfolio.whitePool)} sub={`${portfolio.whiteCount} untapped markets`} />
            <Stat big label="Premium at this capture" value={CrBig(portfolio.premium)} sub={`${capturePct}% of total pool`} />
            <Stat big label="Brokerage scope" value={CrBig(portfolio.brokerage)} sub="revenue intermediated" />
            <Stat big label="Cost to serve" value={CrBig(portfolio.cost)} />
            <Stat big label="Profit" value={CrBig(portfolio.profit)} sub={`${portfolio.margin.toFixed(0)}% margin`} />
          </Stats>
          <Landing title="Projected company position across all target markets" today={base.brokerage} add={portfolio.brokerage}
            by={`+${CrBig(portfolio.brokerage)} · ${portfolio.multiple.toFixed(1)}×`} over={`over ~${sc.years} yrs (phased)`} afterLabel="Company brokerage after" after={CrBig(portfolio.combined)} />
          <p className="mt-4 text-[12.5px] leading-snug text-ink-muted">
            Theoretical ceiling if every target market is entered at the current <b>{capturePct}%</b> capture — a planning upper bound, not a forecast. Adjust the capture slider or strategy below to update this P&L. In practice, entry is phased over two to four markets at a time.
          </p>
        </CardBody>
      </Card>

      {/* Geography — untapped & opportunity by state */}
      <Card>
        <CardHeader
          title="Opportunity Map — India"
          tag={{ label: `${scenario} · ${capturePct}%` }}
          right={<span className="text-[12.5px] text-ink-subtle">select a state for its opportunity</span>}
        />
        <CardBody>
          <OpportunityGeo rows={geoRows} scenarioLabel={scenario} sharePct={`${capturePct}%`} totals={false} />
        </CardBody>
      </Card>

      {/* Target segment selector */}
      <Card>
        <CardHeader title="Market Selection: scope and opportunity" tag={{ label: `${SEGMENTS.length} targets` }} />
        <CardBody>
          <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Market">
            {SEGMENTS.map((s, i) => (
              <button key={s.name} type="button" aria-pressed={i === idx} onClick={() => setIdx(i)} title={s.white ? "Untapped in India" : undefined}
                className={cn("inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[12.5px] font-semibold transition", i === idx ? "border-navy bg-navy text-white" : "border-[var(--border)] text-ink-muted hover:border-navy hover:text-navy")}>
                {s.white && <span className="h-1.5 w-1.5 rounded-full bg-current opacity-60" />}
                {s.name}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="lg:col-span-1">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="font-serif text-[17px] font-semibold text-ink">{seg.name}</h4>
                <span className="pill pill-navy">{seg.stance} fit</span>
                {seg.white && <Untapped>Untapped in India</Untapped>}
              </div>
              <p className="mt-1.5 text-[12.5px] leading-snug text-ink-muted">{seg.scope}</p>
              <p className="mt-2 text-[12.5px] leading-snug text-ink-muted"><span className="font-semibold text-ink">Trend:</span> {seg.trend}</p>
              <button type="button" onClick={() => setStrategyOpen(true)} className="mt-4 w-full rounded-lg bg-navy py-2 text-[12.5px] font-semibold text-white hover:bg-navy-800">View go-to-market strategy</button>
              <div className="mt-5">
                <div className="mb-1 text-[12.5px] font-semibold text-ink">Share of pool captured <span className="font-normal text-ink-subtle">· adjust to select the strategy</span></div>
                <div className="flex items-center gap-3">
                  <span className="min-w-0 flex-1"><Range label="Share of the pool captured, percent" min={1} max={30} value={capturePct} onChange={setCapture} /></span>
                  <span className="w-12 text-right font-mono text-[13px] font-semibold text-ink">{capturePct}%</span>
                </div>
                <div className="mt-1 text-[12.5px] text-ink-subtle">Addressable premium pool ≈ {Cr(seg.pool)}</div>
              </div>
            </div>

            {/* The revenue and profit of this market */}
            <div className="lg:col-span-2">
              <div className="mb-2.5 flex items-center justify-between gap-2">
                <div className="text-[13px] text-ink-muted">P&amp;L impact of entering <span className="font-semibold text-ink">{seg.name}</span></div>
                <span className="pill pill-navy">{scenario} · {capturePct}%</span>
              </div>
              <Stats>
                <Stat label="Premium intermediated" value={Cr(calc.premium)} />
                <Stat label="Brokerage revenue" value={Cr(calc.brokerage)} sub={`${seg.brokPct}% of premium`} />
                <Stat label="Cost to serve" value={Cr(calc.cost)} sub={`${seg.costPct}% ×${sc.costMult.toFixed(2)}`} />
                <Stat label="Profit" value={Cr(calc.profit)} sub={`${calc.margin.toFixed(0)}% margin`} />
              </Stats>

              <div className="mt-5">
                <Landing title="Projected company position on entering" today={base.brokerage} add={calc.brokerage}
                  by={`+${Cr(calc.brokerage)} · ${traj.growthPct.toFixed(0)}%`} over={`over ~${sc.years} yrs`} afterLabel="Brokerage after" after={Cr(traj.newBrokerage)} />
              </div>

              <p className="mt-4 text-[12.5px] leading-snug text-ink-muted">
                <span className="font-semibold text-ink">Cost to meet this revenue:</span> {Cr(calc.cost)} ({seg.costPct}% of brokerage ×{sc.costMult.toFixed(2)} for a {scenario.toLowerCase()} push — distribution, servicing, tech & claims).
                Capturing <b>{capturePct}%</b> of {seg.name} adds <b>{Cr(calc.brokerage)}</b> at a <b>{calc.margin.toFixed(0)}%</b> margin.
              </p>
            </div>
          </div>
        </CardBody>
      </Card>

      {/* Markets by size — premium, brokerage & per-market P&L (click to expand) */}
      <Card>
        <CardHeader
          title="Markets by size — premium, brokerage & P&L"
          tag={{ label: `${rows.length} shown` }}
          right={<Choice label="Markets shown" value={onlyWhite ? "untapped" : "all"} options={[{ id: "all", label: "All" }, { id: "untapped", label: "Untapped only" }]} onChange={(v) => setOnlyWhite(v === "untapped")} />}
        />
        <CardBody className="p-0">
          <div className="overflow-x-auto">
            <table className="fm-table">
              <thead>
                <tr>
                  <th>Market</th>
                  <th className="w-[24%]">Addressable pool</th>
                  <th className="r">Premium</th>
                  <th className="r">Brokerage</th>
                  <th className="r">Profit</th>
                  <th className="r">Margin</th>
                  <th className="w-8" aria-label="Detail"></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ s, i, pnl }) => {
                  const isOpen = openRow === s.name;
                  return (
                    <Fragment key={s.name}>
                      <tr className="cursor-pointer" onClick={() => setOpenRow(isOpen ? null : s.name)}>
                        <td><span className="mr-2 font-semibold text-ink">{s.name}</span>{s.white && <Untapped />}</td>
                        <td>
                          <div className="flex items-center gap-3">
                            <div className="h-1.5 min-w-[40px] flex-1 overflow-hidden rounded-full bg-bg-alt">
                              <div className="h-full" style={{ width: `${(s.pool / MAX_POOL) * 100}%`, background: "var(--actual)" }} />
                            </div>
                            <span className="w-[66px] whitespace-nowrap text-right font-mono text-[12.5px]">{CrBig(s.pool)}</span>
                          </div>
                        </td>
                        <td className="r">{Cr(pnl.premium)}</td>
                        <td className="r font-semibold">{Cr(pnl.brokerage)}</td>
                        <td className="r">{Cr(pnl.profit)}</td>
                        <td className="r text-ink-muted">{pnl.margin.toFixed(0)}%</td>
                        <td className="text-ink-subtle">{isOpen ? <ChevronDown className="h-4 w-4" aria-hidden /> : <ChevronRight className="h-4 w-4" aria-hidden />}</td>
                      </tr>
                      {isOpen && (
                        <tr className="bg-card-alt">
                          <td colSpan={7} className="!p-4">
                            <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                              <div>
                                <p className="text-[12.5px] leading-snug text-ink-muted">{s.scope}</p>
                                <p className="mt-2 text-[12.5px] leading-snug text-ink-muted"><span className="font-semibold text-ink">Trend:</span> {s.trend}</p>
                                <div className="mt-3 flex gap-2">
                                  <button type="button" onClick={(e) => { e.stopPropagation(); setIdx(i); setStrategyOpen(true); }} className="flex-1 rounded-lg bg-navy py-1.5 text-[12.5px] font-semibold text-white hover:bg-navy-800">Strategy</button>
                                  <button type="button" onClick={(e) => { e.stopPropagation(); setIdx(i); }} className="flex-1 rounded-lg border border-[var(--border)] py-1.5 text-[12.5px] font-semibold text-navy hover:border-navy">Focus above</button>
                                </div>
                              </div>
                              <div className="grid grid-cols-2 content-start gap-x-6 gap-y-3 sm:grid-cols-4 lg:col-span-2">
                                <Figure label="Premium intermediated" value={Cr(pnl.premium)} />
                                <Figure label={`Brokerage (${s.brokPct}%)`} value={Cr(pnl.brokerage)} />
                                <Figure label={`Cost to serve (${s.costPct}%×${sc.costMult.toFixed(2)})`} value={Cr(pnl.cost)} />
                                <Figure label={`Profit (${pnl.margin.toFixed(0)}% margin)`} value={Cr(pnl.profit)} />
                              </div>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-[var(--border)] font-semibold">
                  <td>{onlyWhite ? "Untapped total" : "All markets total"}</td>
                  <td className="r">{CrBig(rows.reduce((a, r) => a + r.s.pool, 0))}</td>
                  <td className="r">{Cr(rows.reduce((a, r) => a + r.pnl.premium, 0))}</td>
                  <td className="r">{Cr(rows.reduce((a, r) => a + r.pnl.brokerage, 0))}</td>
                  <td className="r">{Cr(rows.reduce((a, r) => a + r.pnl.profit, 0))}</td>
                  <td></td>
                  <td></td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="px-5 py-3.5 text-[12.5px] leading-snug text-ink-muted">
            Each market&apos;s P&L at the current <b>{scenario}</b> strategy ({capturePct}% capture). Select a row for the detail & per-market breakdown; toggle <b>Untapped only</b> to see the untapped P&L. Bars scale to the largest pool; all figures update with the capture slider.
          </p>
        </CardBody>
      </Card>

      {/* Future of insurance — trends + what to do */}
      <Card>
        <CardHeader title="Industry Outlook: trends and recommended actions" />
        <div className="grid gap-px bg-[var(--border-2)] sm:grid-cols-2 xl:grid-cols-4">
          {TRENDS.map((tr) => (
            <div key={tr.t} className="bg-card p-5">
              <div className="text-[14px] font-semibold text-ink">{tr.t}</div>
              <p className="mt-1 text-[12.5px] leading-snug text-ink-muted">{tr.body}</p>
              <p className="mt-2 text-[12.5px] font-medium leading-snug text-ink">{tr.todo}</p>
            </div>
          ))}
        </div>
      </Card>

      <p className="text-[12.5px] text-ink-muted">
        Figures are planning estimates (addressable pools, broker economics) drawn from public market commentary, not investment advice.
        Select an entry strategy and a target to assess the level of investment in each market and the projected company position.
      </p>

      {strategyOpen && <StrategyModal segment={seg} scenario={scenario} capturePct={capturePct} costMult={sc.costMult} years={sc.years} onClose={() => setStrategyOpen(false)} />}
    </div>
  );
}

function StrategyModal({ segment: s, scenario, capturePct, costMult, years, onClose }: { segment: Segment; scenario: Stance; capturePct: number; costMult: number; years: number; onClose: () => void }) {
  const base = useContext(BaseContext);
  const st = s.strategy;
  const extra = PLAYBOOK_EXTRA[s.name];
  const pnl = segPnl(s, capturePct, costMult);
  // Estimated cost required to capture ("trap") the market — split illustratively.
  const costSplit = [
    { label: "Distribution & acquisition", amt: pnl.cost * 0.40 },
    { label: "Technology & platform", amt: pnl.cost * 0.20 },
    { label: "Servicing & operations", amt: pnl.cost * 0.25 },
    { label: "Claims & underwriting support", amt: pnl.cost * 0.15 },
  ];
  // Where the company lands if we win this market.
  const newBrokerage = base.brokerage + pnl.brokerage;
  const newProfit = base.profit + pnl.profit;
  const costPctOfBrok = pnl.brokerage > 0 ? (pnl.cost / pnl.brokerage) * 100 : 0;
  const profitPctOfBrok = Math.max(0, 100 - costPctOfBrok);
  return (
    <Popup width="max-w-2xl" title={s.name} onClose={onClose}
      tags={<><span className="pill pill-navy">{s.stance} fit</span>{s.white && <Untapped>Untapped in India</Untapped>}</>}
      sub={<>Go-to-market strategy · Pool ≈ {Cr(s.pool)} · brokerage {s.brokPct}% · cost-to-serve {s.costPct}%</>}>
      <div className="divide-y divide-[var(--border-2)] text-[12.5px] leading-snug text-ink-muted [&>*]:px-5 [&>*]:py-4">
        {extra && (
          <section>
            <h4 className={HEAD}>Strategic objective</h4>
            <p className="mt-1 font-serif text-[17px] font-semibold leading-snug text-ink">{extra.bigBet}</p>
          </section>
        )}

        {/* P&L of this market at the current strategy */}
        <section>
          <div className="mb-2.5 flex items-baseline justify-between gap-3">
            <h4 className={HEAD}>Profit &amp; Loss — capturing {capturePct}% of {s.name}</h4>
            <span className="text-[12.5px] text-ink-subtle">{scenario} · ~{years} yr ramp</span>
          </div>
          <div className="space-y-1.5">
            <PLLine label="Premium intermediated" value={Cr(pnl.premium)} />
            <PLLine label={`Brokerage revenue (${s.brokPct}% of premium)`} value={Cr(pnl.brokerage)} strong />
            <p className="pt-1.5 text-ink-subtle">Estimated cost to capture the market</p>
            {costSplit.map((c) => <PLLine key={c.label} label={c.label} value={`(${Cr(c.amt)})`} indent />)}
            <PLLine label="Total cost-to-serve" value={`(${Cr(pnl.cost)})`} strong border />
            <PLLine label={`Operating profit (${pnl.margin.toFixed(0)}% margin)`} value={Cr(pnl.profit)} strong border />
          </div>
          <div className="mt-3.5 flex h-5 w-full overflow-hidden rounded text-[12px] font-semibold">
            <div className="flex items-center overflow-hidden" style={{ width: `${costPctOfBrok}%`, background: "var(--cost-b)", color: "var(--deep-1)" }}><span className="truncate pl-2">Cost {Cr(pnl.cost)}</span></div>
            <div className="flex items-center justify-end overflow-hidden text-card" style={{ width: `${profitPctOfBrok}%`, background: "var(--profit)" }}><span className="truncate pr-2">Profit {Cr(pnl.profit)}</span></div>
          </div>
          <p className="mt-1.5 text-[12.5px] text-ink-subtle">For every ₹100 of brokerage, ₹{costPctOfBrok.toFixed(0)} is cost-to-serve and ₹{profitPctOfBrok.toFixed(0)} is profit.</p>
        </section>

        {/* Where the company lands — revenue & profit jump */}
        <section>
          <h4 className={HEAD}>Projected position on winning this market</h4>
          <div className="mt-2.5 grid grid-cols-1 gap-5 sm:grid-cols-2">
            <JumpBar label="Brokerage revenue" today={base.brokerage} after={newBrokerage} of="revenue" />
            <JumpBar label="Operating profit" today={base.profit} after={newProfit} of="profit" />
          </div>
          <p className="mt-2.5 text-[12.5px] text-ink-subtle">From today&apos;s <b>{Cr(base.brokerage)}</b> brokerage and <b>{Cr(base.profit)}</b> profit ({base.label}). This one market alone takes the company to <b className="text-ink">{Cr(newBrokerage)}</b> revenue and <b className="text-ink">{Cr(newProfit)}</b> profit at {capturePct}% capture.</p>
        </section>

        <p>{s.scope}</p>

        {extra && (
          <section className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            <Note title="Market timing">{extra.whyNow}</Note>
            <Note title="12-month success criteria">{extra.win}</Note>
          </section>
        )}

        <section>
          <h4 className={HEAD}>Competitive advantage and defence</h4>
          <p className="mt-1 text-[13.5px] font-medium text-ink">{st.moat}</p>
        </section>

        <section className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
          <Note title="Initial segment">{st.beachhead}</Note>
          <Note title="Distribution channel">{st.channel}</Note>
          <Note title="Product proposition">{st.product}</Note>
          <Note title="Pricing model">{st.pricing}</Note>
          <Note title="Partners">{st.partners}</Note>
        </section>

        <section className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
          <div>
            <h4 className={HEAD}>First three actions</h4>
            <ol className="mt-1.5 list-decimal space-y-1.5 pl-5 marker:font-semibold marker:text-ink">{st.moves.map((m) => <li key={m}>{m}</li>)}</ol>
          </div>
          <div>
            <h4 className={HEAD}>Key performance indicators</h4>
            <ul className="mt-1.5 list-disc space-y-1.5 pl-5 marker:text-ink-subtle">{st.kpis.map((k) => <li key={k}>{k}</li>)}</ul>
          </div>
        </section>

        <p className="text-[12.5px] text-ink-subtle">
          Strategy is an illustrative planning playbook for a broker-led entry (Design / Run / Service). Addressable pool and economics are estimates, not advice; any product needs insurer/reinsurer capacity and IRDAI approval.
        </p>
      </div>
    </Popup>
  );
}

const TRENDS = [
  { t: "IRDAI commission caps", body: "Proposed caps — 0% motor TP, 5% motor OD, 2.5% group health.", todo: "Shift mix to fee / subscription and specialty where commission caps do not apply." },
  { t: "AI-native distribution", body: "AI onboarding, monitoring and claim intake; humans approve claims.", todo: "Automate the funnel; keep people on approvals & legal — lower cost per policy." },
  { t: "Embedded insurance", body: "Covers sold at checkout, inside a partner's journey, no claim form.", todo: "Build API-first embedded programs with marketplaces & OEMs." },
  { t: "Specialty & parametric", body: "Reinsurer-backed programs for new risks (EV, gig, events, shipment).", todo: "Launch 2–3 specialty lines; capture the highest brokerage %." },
];

/** Where the company lands: the brokerage of today, what entry adds, and the two together. */
function Landing({ title, today, add, by, over, afterLabel, after }: { title: string; today: number; add: number; by: string; over: string; afterLabel: string; after: string }) {
  const now = today + add > 0 ? (today / (today + add)) * 100 : 100;
  return (
    <div>
      <h4 className={HEAD}>{title}</h4>
      <div className="mt-2 grid grid-cols-3 items-end gap-3">
        <Figure label="Brokerage today" value={Cr(today)} />
        <div className="text-center"><div className="font-mono text-[13px] font-semibold text-ink">{by}</div><div className="text-[12.5px] text-ink-subtle">{over}</div></div>
        <Figure className="text-right" label={afterLabel} value={after} />
      </div>
      <div className="mt-2.5 flex h-2.5 w-full overflow-hidden rounded-full">
        <div className="h-full" style={{ width: `${now}%`, background: "var(--actual)" }} title="Brokerage today" />
        <div className="h-full flex-1" style={{ background: "var(--actual-2)" }} title="New brokerage" />
      </div>
    </div>
  );
}

function PLLine({ label, value, strong, indent, border }: { label: string; value: string; strong?: boolean; indent?: boolean; border?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3", border && "border-t border-[var(--border-2)] pt-2", strong && "font-semibold text-ink")}>
      <span className={cn(indent && "pl-3")}>{label}</span>
      <span className="whitespace-nowrap font-mono">{value}</span>
    </div>
  );
}

function JumpBar({ label, today, after, of }: { label: string; today: number; after: number; of: "revenue" | "profit" }) {
  const jump = Math.max(0, after - today);
  const jumpPct = today > 0 ? (jump / today) * 100 : 0;
  const todayW = after > 0 ? (today / after) * 100 : 100;
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between gap-2 text-[12.5px]">
        <span className="font-semibold text-ink">{label}</span>
        <span className="font-mono text-ink-subtle"><b className="text-ink">{Cr(today)}</b> to <b className="text-ink">{Cr(after)}</b></span>
      </div>
      <div className="flex h-5 w-full overflow-hidden rounded text-[12px] font-semibold">
        <div className="flex items-center overflow-hidden text-card" style={{ width: `${todayW}%`, background: "var(--actual)" }}><span className="truncate pl-2">today</span></div>
        <div className="flex items-center justify-end overflow-hidden text-ink" style={{ width: `${100 - todayW}%`, background: "var(--actual-2)" }}><span className="truncate pr-2">+{Cr(jump)}</span></div>
      </div>
      <div className="mt-1 text-[12.5px] font-medium text-ink">+{jumpPct.toFixed(0)}% {of}</div>
    </div>
  );
}
