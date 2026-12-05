"use client";

import { Fragment, useMemo, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";

// Company base — FY 2026-27 actual brokerage revenue (₹ Cr). Planning anchor
// for "where the company goes" if we enter a new market.
const BASE_BROKERAGE_CR = 28.97; // ≈ ₹2896.5 L YTD actual
const BASE_PROFIT_CR = 9.89; //   ≈ ₹988.8 L EBITDA

type Stance = "Conservative" | "Moderate" | "Aggressive";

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
type Segment = {
  name: string; scope: string; pool: number; brokPct: number; costPct: number;
  stance: Stance; trend: string; white?: boolean; strategy: Strategy;
};

// Target segments — illustrative addressable pools (₹ Cr), typical broker
// economics and the market trend. Figures are planning estimates, not advice.
// white:true = white-space in India (not yet meaningfully targeted by insurers).
const SEGMENTS: Segment[] = [
  { name: "Creator Economy", scope: "Income, legal, identity & scam cover for monetised creators, founders & freelancers.", pool: 2500, brokPct: 12, costPct: 45, stance: "Aggressive", trend: "~20L monetised creators; BCG sees 2–2.5M by 2025. Membership-wrapped covers, day-one onboarding.",
    strategy: { beachhead: "Mid-tier creators (10k–500k followers) on 1–2 platforms where monetisation is active.", channel: "Embed at the creator-tool / MCN / payout-platform layer; day-one opt-in at onboarding.", product: "Membership-wrapped bundle: income protection + cyber/scam + gadget + legal/takedown.", pricing: "Low monthly subscription scaling with insured income; annual loyalty discount.", partners: "Creator agencies (MCNs), payout fintechs, gear retailers, platform partner programs.", moat: "Own the embedded placement + claims-experience data rivals can't see.", moves: ["Sign one MCN / payout platform as an anchor distribution partner.", "Launch the income-protection hero SKU; attach gadget + cyber as add-ons.", "Seed reunion/payout stories for organic creator-to-creator referral."], kpis: ["Attach rate at onboarding", "Blended brokerage %", "12-month retention"] } },
  { name: "Gig & Platform Workers", scope: "Accident & micro-health for delivery, mobility and platform fleets.", pool: 1800, brokPct: 10, costPct: 40, stance: "Moderate", trend: "High volume / low ticket; embedded at worker onboarding, paid per active week.",
    strategy: { beachhead: "One large delivery/mobility platform's active-rider base in metros.", channel: "Platform-sponsored / payroll-deducted; auto-enrol at worker onboarding.", product: "Pay-per-active-week accident + micro-health + daily-income top-up.", pricing: "Per-active-week micro-premium; platform co-funds a base tier.", partners: "Aggregator platforms, fleet operators, NBFC payout rails.", moat: "Integration into the platform's active-worker data = pricing & low-cost servicing edge.", moves: ["Win one platform MOU with auto-enrol.", "Automate weekly billing off active-status API.", "Add heat / strike income top-ups as viral add-ons."], kpis: ["Active-worker penetration", "Loss ratio", "Cost per policy serviced"] } },
  { name: "EV & Rooftop Solar", scope: "Battery & asset warranty and parametric cover for EV and solar.", pool: 3200, brokPct: 11.5, costPct: 42, stance: "Aggressive", trend: "Grows with EV & solar adoption; parametric, no-claim-form service.",
    strategy: { beachhead: "EV OEM / solar EPC point-of-sale in high-adoption states.", channel: "Embedded at vehicle/panel purchase & financing; dealer & installer network.", product: "Battery-degradation & asset warranty + parametric generation-shortfall cover.", pricing: "One-time embedded premium financed with the asset; annual renewal tail.", partners: "EV OEMs, solar EPCs, battery makers, green-loan NBFCs.", moat: "OEM/EPC exclusivity + telematics/generation data for parametric pricing.", moves: ["Sign 2 EV OEMs or solar EPCs for POS attach.", "Launch generation-shortfall parametric with a reinsurer.", "Bundle into green-financing so it rides the loan."], kpis: ["POS attach rate", "Parametric basis risk", "Renewal conversion"] } },
  { name: "SME Embedded", scope: "At-checkout covers inside SME & marketplace journeys (API-first).", pool: 4000, brokPct: 12.5, costPct: 38, stance: "Moderate", trend: "Embedded insurance scaling via APIs; sold inside a brand's journey.",
    strategy: { beachhead: "One vertical SaaS / marketplace with a large SME base (e.g. logistics, retail).", channel: "API-first embed inside the partner's checkout / dashboard.", product: "Contextual covers: shop/stock, liability, credit, cyber — sold inside the journey.", pricing: "Usage / transaction-linked premium; revenue-share with the platform.", partners: "Vertical SaaS, B2B marketplaces, ONDC players, SME neobanks.", moat: "Deep API integration + the platform's transaction data as underwriting signal.", moves: ["Ship a drop-in insurance API + partner revenue-share.", "Land one anchor platform per quarter.", "Instrument contextual triggers for in-journey offers."], kpis: ["Partners live", "In-journey conversion", "Premium per partner"] } },
  { name: "Specialty / Parametric", scope: "Trip, shipment, event & weather parametric programs, reinsurer-backed.", pool: 1500, brokPct: 15, costPct: 48, stance: "Aggressive", trend: "Design / Run / Service model; strongest brokerage %, higher cost-to-serve.",
    strategy: { beachhead: "A single well-understood index (weather or shipment delay) with clean data.", channel: "Direct to programme sponsors + embedded in travel/logistics platforms.", product: "Design/Run/Service parametric programmes with a reinsurer on capacity.", pricing: "Programme fee + brokerage; pay-per-event consumer SKUs.", partners: "Reinsurers, weather/data providers, travel & logistics platforms.", moat: "Programme design IP + reinsurer relationships + settlement-data flywheel.", moves: ["Stand up one flagship index programme end-to-end.", "Lock a reinsurer capacity line.", "Package a consumer one-tap SKU on top."], kpis: ["Programmes live", "Basis risk", "Brokerage % captured"] } },
  { name: "Distributor-AI", scope: "AI-efficient distribution for dealers, brokers & corporate agents.", pool: 5000, brokPct: 8, costPct: 35, stance: "Conservative", trend: "IRDAI commission-cap proposals push cost-efficient, tech-led distribution.",
    strategy: { beachhead: "Edme's own book + a cluster of sub-brokers/corporate agents to digitise.", channel: "AI-assisted quoting/servicing portal for the distribution network.", product: "Tech-led distribution stack: AI onboarding, quote, renewal, claim intake.", pricing: "Thin brokerage at scale; SaaS/platform fee from onboarded distributors.", partners: "Sub-brokers, corporate agents, POSPs, insurer APIs.", moat: "Lowest cost-to-serve per policy — defensible once caps compress margins.", moves: ["Automate onboarding + renewals to cut cost per policy.", "Onboard a cohort of sub-brokers onto the portal.", "Keep humans only on approvals & complex claims."], kpis: ["Cost per policy", "Policies per FTE", "Distributor NPS"] } },
  // --- Targeted niches ---
  { name: "Cyber & UPI Scam", scope: "Instant micro-cover for UPI/phishing fraud, individual & SME cyber, data-breach liability.", pool: 2200, brokPct: 13, costPct: 40, stance: "Aggressive", trend: "UPI fraud at record highs; 24-hour provisional payout embedded in pay apps is a land-grab.",
    strategy: { beachhead: "One large pay-app / neobank user base in fraud-heavy geographies.", channel: "Embedded at the payment layer; opt-in micro-cover at checkout.", product: "Scam-Back 24h provisional payout + SME cyber + data-breach liability.", pricing: "Tiny monthly micro-premium; per-incident caps to control severity.", partners: "UPI apps, neobanks, cyber-cell/complaint rails, fraud-scoring vendors.", moat: "Point-of-payment placement + fraud-signal data for fast, controlled payouts.", moves: ["Integrate one pay-app with 24h provisional payout.", "Stand up fraud-scoring + complaint-reference validation.", "Add SME cyber as an upsell."], kpis: ["Attach at checkout", "Fraud loss ratio", "Clawback recovery rate"] } },
  { name: "Senior & Elder Care", scope: "OPD-led health, home-nursing, fall & critical-illness cover for 60+ and their adult children.", pool: 3500, brokPct: 11, costPct: 46, stance: "Moderate", trend: "Ageing India + NRI children paying for parents; subscription home-care wrap.",
    strategy: { beachhead: "NRI children buying for parents + urban 55+ via eldercare platforms.", channel: "D2C + eldercare/home-health platforms; NRI-targeted digital.", product: "OPD + home-nursing + fall/critical-illness wrapped in a care subscription.", pricing: "Monthly care subscription; family/parent-pack pricing.", partners: "Home-healthcare providers, diagnostic chains, eldercare startups.", moat: "Care-service bundle + relationship with the paying adult child.", moves: ["Bundle cover into an eldercare subscription.", "Run NRI-targeted parent-cover campaigns.", "Tie-up home-nursing & diagnostics for service."], kpis: ["Family-pack attach", "Renewal", "Care-service NPS"] } },
  { name: "Climate & Parametric Agri", scope: "Rainfall, heat & yield-index cover for farmers, FPOs and agri-supply chains.", pool: 2800, brokPct: 12, costPct: 50, stance: "Aggressive", trend: "Weather volatility + govt push; index triggers auto-pay, no surveyor, reinsurer-backed.",
    strategy: { beachhead: "FPOs and agri-input/agri-fintech supply chains in volatile-weather districts.", channel: "Aggregate via FPOs, agri-input dealers, agri-lenders — not farmer-by-farmer.", product: "Rainfall/heat/yield index cover with auto-pay, no surveyor.", pricing: "Season-priced index premium; often lender/government co-funded.", partners: "FPOs, agri-fintechs, weather-data, reinsurers, state schemes.", moat: "District-level index design + aggregator relationships lower acquisition cost.", moves: ["Partner 2–3 FPOs / agri-lenders for aggregation.", "Design district indices with a reinsurer.", "Automate index settlement to UPI."], kpis: ["Farmers covered via aggregators", "Basis risk", "Acquisition cost"] } },
  { name: "Pet & Companion Animal", scope: "Pet health, surgery, third-party liability and lost-pet reunion cover.", pool: 900, brokPct: 14, costPct: 44, stance: "Moderate", trend: "Urban pet boom; high attach via vet clinics & pet-commerce, strong brokerage %.",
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
  { name: "Migrant & Blue-Collar", white: true, scope: "Portable accident, health & income micro-cover for interstate migrant and construction workers.", pool: 2600, brokPct: 10, costPct: 44, stance: "Aggressive", trend: "Huge, mobile, largely uninsured workforce; portability across states is the unsolved problem.",
    strategy: { beachhead: "Contractors / construction & factory employers with large migrant workforces.", channel: "Employer / contractor-sponsored + labour-union & welfare-board tie-ups.", product: "Portable accident + micro-health + income top-up that follows the worker across states.", pricing: "Employer-funded base + low worker top-up; per-active-month billing.", partners: "Contractors, labour unions, state welfare boards, NBFC rails.", moat: "Portability engine + employer relationships in a market no one has cracked.", moves: ["Sign 2–3 large contractors for sponsored cover.", "Build the cross-state portability + Aadhaar-light KYC.", "Tie into welfare-board schemes."], kpis: ["Workers covered", "Portability retention", "Cost per policy"] } },
  { name: "Green Hydrogen & BESS", white: true, scope: "Construction, equipment & business-interruption cover for green-hydrogen and battery-storage projects.", pool: 1500, brokPct: 13, costPct: 46, stance: "Aggressive", trend: "National Green Hydrogen Mission + grid-scale storage boom; new tech with almost no tailored cover yet.",
    strategy: { beachhead: "Funded green-H2 / grid-scale BESS projects reaching financial close.", channel: "Direct to developers & EPCs; placed with reinsurers on new-tech risk.", product: "CAR/EAR construction, equipment breakdown, BI and performance warranty.", pricing: "Project-value brokerage; multi-year programme fees.", partners: "Renewable developers, EPCs, equipment OEMs, green lenders, reinsurers.", moat: "Early new-tech underwriting data + lender-required placement position.", moves: ["Build a green-tech risk engineering capability.", "Win 2–3 project placements at financial close.", "Partner green lenders who mandate cover."], kpis: ["Projects placed", "Sum insured", "Lender tie-ups"] } },
  { name: "Cold Chain & Perishables", white: true, scope: "Spoilage & parametric temperature-breach cover for agri, pharma and food cold chains.", pool: 1100, brokPct: 14, costPct: 47, stance: "Moderate", trend: "Cold-chain expanding fast (pharma, quick-commerce, agri-export); spoilage is largely self-insured today.",
    strategy: { beachhead: "Pharma & food cold-chain operators and quick-commerce dark stores.", channel: "Embedded via cold-chain IoT/logistics platforms.", product: "Parametric temperature-breach + spoilage + transit cover, IoT-triggered.", pricing: "Per-shipment / per-reefer; volume programme pricing.", partners: "Cold-chain logistics, IoT sensor vendors, pharma & food exporters.", moat: "IoT sensor-data integration enables instant, low-dispute parametric payouts.", moves: ["Integrate with a cold-chain IoT platform.", "Launch per-shipment temperature-breach cover.", "Sign pharma/food export anchors."], kpis: ["Shipments covered", "Sensor-triggered claim ratio", "Dispute rate"] } },
  { name: "Study-Abroad & Edtech", white: true, scope: "Tuition-fee protection, overseas student health & visa-refusal cover for Indian students abroad.", pool: 1800, brokPct: 12, costPct: 41, stance: "Aggressive", trend: "Huge study-abroad outflow; travel is covered but tuition-loss, visa-refusal and dropout risk are not.",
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
  "Distributor-AI": { bigBet: "Have the lowest cost-to-serve per policy in the market when commission caps bite.", whyNow: "IRDAI commission caps will crush high-cost distributors — tech-led survives.", win: "Sub-broker cohort onboarded + cost-per-policy halved in 12 months." },
  "Cyber & UPI Scam": { bigBet: "Pay India's UPI-fraud victims within 24 hours — a national-scale land-grab at the payment layer.", whyNow: "UPI fraud is at record highs and politically hot; first embedded payout wins the market.", win: "1 pay-app/neobank integration + fraud-scoring live in 12 months." },
  "Senior & Elder Care": { bigBet: "Own the parent-cover relationship with India's NRI children paying from abroad.", whyNow: "Ageing India + NRI remittance-for-care is a fast, underserved wave.", win: "Eldercare subscription bundle + NRI campaign funnel live in 12 months." },
  "Climate & Parametric Agri": { bigBet: "Settle farmer weather claims to UPI with zero surveyors, at FPO scale.", whyNow: "Weather volatility + government push make index cover inevitable — aggregators are forming now.", win: "2–3 FPO/agri-lender tie-ups + district indices live in 12 months." },
  "Pet & Companion Animal": { bigBet: "Make lost-pet reunions the viral hook that sells mainstream pet cover.", whyNow: "Urban pet ownership is booming; attach via vets is wide open and high-margin.", win: "Vet-chain + pet-commerce attach + QR reunion live in 12 months." },
  "Women & Femtech Health": { bigBet: "Become the life-stage insurer women actually trust, via femtech & employers.", whyNow: "Women's health is structurally under-insured; femtech gives trusted distribution now.", win: "1–2 femtech embeds + a fertility SKU + employer packs in 12 months." },
  "Drone & Commercial UAV": { bigBet: "Be the specialist drone insurer in a near-empty, high-brokerage niche.", whyNow: "DGCA-regulated commercial drone ops are scaling with almost no tailored cover.", win: "OEM/training referrals + per-flight app cover live in 12 months." },
  "Space & NewSpace": { bigBet: "Build India's first domestic space-insurance capability and own the category.", whyNow: "IN-SPACe opened space to private players — zero local broking capability exists yet.", win: "Space-risk desk + 2–3 funded NewSpace accounts placed in 12 months." },
  "Mental Health & Wellness": { bigBet: "Make mental-health cover a standard, parity-compliant benefit employers buy.", whyNow: "Demand is exploding and IRDAI mandates parity — yet policies still exclude it.", win: "Employer EAP SKU + 1 teletherapy embed + counsellor network in 12 months." },
  "Migrant & Blue-Collar": { bigBet: "Solve cross-state portability no one has cracked for 100M+ migrant workers.", whyNow: "A massive, mobile, uninsured workforce with rising employer & welfare-board mandates.", win: "2–3 large contractors sponsored + portability engine live in 12 months." },
  "Green Hydrogen & BESS": { bigBet: "Be the lender-mandated broker on every green-hydrogen & grid-storage project.", whyNow: "National Green Hydrogen Mission + BESS boom = new-tech risk with no tailored cover.", win: "Green-tech risk desk + 2–3 project placements at financial close in 12 months." },
  "Cold Chain & Perishables": { bigBet: "Turn IoT temperature data into instant, no-dispute spoilage payouts.", whyNow: "Cold chain is expanding fast (pharma, quick-commerce) while spoilage stays self-insured.", win: "1 cold-chain IoT integration + per-shipment cover + anchors in 12 months." },
  "Study-Abroad & Edtech": { bigBet: "Capture the student at loan/application stage — before travel cover is even bought.", whyNow: "Record study-abroad outflow; tuition-loss & visa-refusal risk is completely uncovered.", win: "Top consultancies + loan NBFCs embedded + visa-refusal SKU in 12 months." },
  "Esports & Gaming": { bigBet: "Be the first and only insurer of India's competitive gaming economy.", whyNow: "Prize pools, pro teams and events are scaling with no tailored insurance at all.", win: "1–2 flagship tournaments insured + streamer/gear packs in 12 months." },
  "Semiconductor & Deep-Tech Fabs": { bigBet: "Build the specialist fab-risk desk that every Semiconductor Mission project must use.", whyNow: "India is funding fabs & ATMP plants now — ultra-specialist risk with no local capability.", win: "High-tech risk desk + 1 fab/ATMP placement + global capacity in 12 months." },
};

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
// Large-number variant with thousands separators (e.g. ₹44,300 Cr).
const CrBig = (v: number) => `₹${Math.round(v).toLocaleString("en-IN")} Cr`;
const STANCE_COLOR: Record<string, string> = { Conservative: "#1C3687", Moderate: "#00875a", Aggressive: "#ED1B2F" };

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

export default function MarketOpportunityClient() {
  const [scenario, setScenario] = useState<Stance>("Moderate");
  const [idx, setIdx] = useState(0);
  const seg = SEGMENTS[idx];
  const sc = SCENARIOS[scenario];
  const [capturePct, setCapturePct] = useState(sc.capture);
  const [activeProduct, setActiveProduct] = useState<ViralProduct | null>(null);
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
    const newBrokerage = BASE_BROKERAGE_CR + calc.brokerage;
    const newProfit = BASE_PROFIT_CR + calc.profit;
    const growthPct = (calc.brokerage / BASE_BROKERAGE_CR) * 100;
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
    const combined = BASE_BROKERAGE_CR + brokerage;
    const multiple = combined / BASE_BROKERAGE_CR;
    return { pool, whitePool, whiteCount, premium, brokerage, cost, profit, margin, combined, multiple };
  }, [capturePct, sc.costMult]);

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

      {/* Total market opportunity — slider-reactive overall P&L across all targets */}
      <Card>
        <CardHeader
          title="Total Market Opportunity — all targets combined"
          tag={{ label: `${scenario} · ${capturePct}%`, tone: scenario === "Aggressive" ? "red" : scenario === "Moderate" ? "green" : "navy" }}
          right={<span className="text-[10.5px] text-ink-subtle">auto-updates with the capture slider</span>}
        />
        <CardBody>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
            <Tile label="Total addressable market" value={CrBig(portfolio.pool)} sub={`${SEGMENTS.length} target markets`} tone="navy" big />
            <Tile label="Untapped market size" value={CrBig(portfolio.whitePool)} sub={`${portfolio.whiteCount} white-space markets`} tone="gold" big />
            <Tile label="Premium at this capture" value={CrBig(portfolio.premium)} sub={`${capturePct}% of total pool`} tone="navy" big />
            <Tile label="Brokerage scope" value={CrBig(portfolio.brokerage)} sub="revenue intermediated" tone="green" big />
            <Tile label="Cost to serve" value={CrBig(portfolio.cost)} tone="red" big />
            <Tile label="Profit" value={CrBig(portfolio.profit)} sub={`${portfolio.margin.toFixed(0)}% margin`} tone="gold" big />
          </div>

          {/* Where the whole company lands */}
          <div className="mt-3 rounded-xl border border-navy/15 bg-navy/[0.03] p-3.5">
            <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle mb-2">Where the company lands if we attack the whole book</div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
              <div>
                <div className="text-[10px] text-ink-subtle font-semibold">Brokerage today</div>
                <div className="font-mono text-[16px] font-bold text-ink">{Cr(BASE_BROKERAGE_CR)}</div>
              </div>
              <div className="text-center">
                <div className="text-[18px]" style={{ color: sc.color }}>→</div>
                <div className="text-[10px] font-bold" style={{ color: sc.color }}>+{CrBig(portfolio.brokerage)} · {portfolio.multiple.toFixed(1)}×</div>
                <div className="text-[9.5px] text-ink-subtle">over ~{sc.years} yrs (phased)</div>
              </div>
              <div className="text-right">
                <div className="text-[10px] text-ink-subtle font-semibold">Company brokerage after</div>
                <div className="font-mono text-[18px] font-bold text-edgreen">{CrBig(portfolio.combined)}</div>
              </div>
            </div>
            <Bar base={BASE_BROKERAGE_CR} add={portfolio.brokerage} color={sc.color} />
          </div>
          <p className="text-[11px] text-ink-muted mt-3 leading-snug">
            Theoretical ceiling if every target is pursued at the current <b>{capturePct}%</b> capture — a planning upper bound, not a forecast. Drag the capture slider below (or switch strategy) and this overall P&L recomputes instantly. Realistically you phase into 2–4 markets at a time.
          </p>
        </CardBody>
      </Card>

      {/* Flagship productised play (adapted from the creator-membership concept) */}
      <CreatorMembership />

      {/* Target segment selector */}
      <Card>
        <CardHeader title="Target a Market — scope & opportunity" tag={{ label: `${SEGMENTS.length} targets`, tone: "navy" }} />
        <CardBody>
          <div className="flex flex-wrap gap-2 mb-4">
            {SEGMENTS.map((s, i) => (
              <button key={s.name} onClick={() => setIdx(i)}
                className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold transition border inline-flex items-center gap-1.5 ${
                  i === idx ? "bg-navy text-white border-navy" : "bg-white text-ink-muted border-[var(--border)] hover:border-navy hover:text-navy"
                }`}>
                {s.white && <span className={`w-1.5 h-1.5 rounded-full ${i === idx ? "bg-gold" : "bg-edgreen"}`} title="Untapped in India" />}
                {s.name}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-1">
              <div className="flex items-center gap-2 flex-wrap">
                <div className="text-[15px] font-bold text-navy">{seg.name}</div>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded text-white" style={{ background: STANCE_COLOR[seg.stance] }}>{seg.stance} fit</span>
                {seg.white && <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-edgreen/15 text-edgreen">Untapped in India</span>}
              </div>
              <p className="text-[12px] text-ink-muted mt-1.5 leading-snug">{seg.scope}</p>
              <div className="mt-3 text-[11.5px] text-ink-muted bg-navy/[0.04] rounded-lg px-3 py-2 leading-snug">
                <span className="font-semibold text-navy">Trend:</span> {seg.trend}
              </div>
              <button
                onClick={() => setStrategyOpen(true)}
                className="mt-3 w-full rounded-lg bg-navy text-white text-[12px] font-bold py-2 hover:bg-navy/90 transition"
              >
                🎯 How to target this market — go-to-market strategy →
              </button>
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

      {/* Markets by size — premium, brokerage & per-market P&L (click to expand) */}
      <Card>
        <CardHeader
          title="Markets by size — premium, brokerage & P&L"
          tag={{ label: `${rows.length} shown`, tone: "navy" }}
          right={
            <div className="inline-flex rounded-lg border border-[var(--border)] overflow-hidden text-[11px] font-semibold">
              <button onClick={() => setOnlyWhite(false)} className={`px-2.5 py-1 transition ${!onlyWhite ? "bg-navy text-white" : "bg-white text-ink-muted hover:text-navy"}`}>All</button>
              <button onClick={() => setOnlyWhite(true)} className={`px-2.5 py-1 transition ${onlyWhite ? "bg-edgreen text-white" : "bg-white text-ink-muted hover:text-edgreen"}`}>Untapped only</button>
            </div>
          }
        />
        <CardBody>
          <div className="overflow-x-auto">
            <table className="w-full text-[12px] border-collapse">
              <thead>
                <tr className="text-[9.5px] uppercase tracking-wider text-ink-subtle text-left border-b border-[var(--border)]">
                  <th className="py-2 pr-3 font-bold">Market</th>
                  <th className="py-2 pr-3 font-bold w-[22%]">Addressable pool</th>
                  <th className="py-2 pr-3 font-bold text-right">Premium</th>
                  <th className="py-2 pr-3 font-bold text-right">Brokerage</th>
                  <th className="py-2 pr-3 font-bold text-right">Profit</th>
                  <th className="py-2 pr-3 font-bold text-right">Margin</th>
                  <th className="py-2 font-bold w-6"></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ s, i, pnl }) => {
                  const isOpen = openRow === s.name;
                  return (
                    <Fragment key={s.name}>
                      <tr
                        className="border-b border-[var(--border-2)] hover:bg-navy/[0.02] cursor-pointer align-middle"
                        onClick={() => setOpenRow(isOpen ? null : s.name)}
                      >
                        <td className="py-2 pr-3">
                          <div className="flex items-center gap-1.5">
                            {s.white && <span className="w-1.5 h-1.5 rounded-full bg-edgreen flex-shrink-0" title="Untapped in India" />}
                            <span className="font-semibold text-navy">{s.name}</span>
                            {s.white && <span className="text-[8.5px] font-bold uppercase tracking-wider px-1 py-0.5 rounded bg-edgreen/15 text-edgreen">Untapped</span>}
                          </div>
                        </td>
                        <td className="py-2 pr-3">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-1.5 bg-bg-alt rounded overflow-hidden min-w-[40px]">
                              <div className="h-full rounded" style={{ width: `${(s.pool / MAX_POOL) * 100}%`, background: STANCE_COLOR[s.stance] }} />
                            </div>
                            <span className="font-mono text-[11px] text-ink-muted w-[62px] text-right">{CrBig(s.pool)}</span>
                          </div>
                        </td>
                        <td className="py-2 pr-3 text-right font-mono text-ink">{Cr(pnl.premium)}</td>
                        <td className="py-2 pr-3 text-right font-mono font-bold text-edgreen">{Cr(pnl.brokerage)}</td>
                        <td className="py-2 pr-3 text-right font-mono text-gold">{Cr(pnl.profit)}</td>
                        <td className="py-2 pr-3 text-right font-mono text-ink-muted">{pnl.margin.toFixed(0)}%</td>
                        <td className="py-2 text-ink-subtle text-center">{isOpen ? "▾" : "▸"}</td>
                      </tr>
                      {isOpen && (
                        <tr className="border-b border-[var(--border-2)] bg-navy/[0.02]">
                          <td colSpan={7} className="py-3 px-3">
                            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                              <div className="lg:col-span-1">
                                <p className="text-[11.5px] text-ink-muted leading-snug">{s.scope}</p>
                                <div className="mt-2 text-[11px] text-ink-muted bg-white rounded-lg border border-[var(--border)] px-2.5 py-1.5 leading-snug">
                                  <span className="font-semibold text-navy">Trend:</span> {s.trend}
                                </div>
                                <div className="mt-2 flex gap-2">
                                  <button onClick={(e) => { e.stopPropagation(); setIdx(i); setStrategyOpen(true); }}
                                    className="flex-1 rounded-lg bg-navy text-white text-[11px] font-bold py-1.5 hover:bg-navy/90 transition">
                                    🎯 Strategy
                                  </button>
                                  <button onClick={(e) => { e.stopPropagation(); setIdx(i); }}
                                    className="flex-1 rounded-lg border border-navy text-navy text-[11px] font-bold py-1.5 hover:bg-navy/5 transition">
                                    Focus above
                                  </button>
                                </div>
                              </div>
                              <div className="lg:col-span-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
                                <MiniStat label="Premium intermediated" value={Cr(pnl.premium)} tone="navy" />
                                <MiniStat label={`Brokerage (${s.brokPct}%)`} value={Cr(pnl.brokerage)} tone="green" />
                                <MiniStat label={`Cost to serve (${s.costPct}%×${sc.costMult.toFixed(2)})`} value={Cr(pnl.cost)} tone="red" />
                                <MiniStat label={`Profit (${pnl.margin.toFixed(0)}% margin)`} value={Cr(pnl.profit)} tone="gold" />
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
                <tr className="border-t-2 border-navy/20 font-bold text-navy">
                  <td className="py-2 pr-3">{onlyWhite ? "Untapped total" : "All markets total"}</td>
                  <td className="py-2 pr-3 font-mono text-right">{CrBig(rows.reduce((a, r) => a + r.s.pool, 0))}</td>
                  <td className="py-2 pr-3 text-right font-mono">{Cr(rows.reduce((a, r) => a + r.pnl.premium, 0))}</td>
                  <td className="py-2 pr-3 text-right font-mono text-edgreen">{Cr(rows.reduce((a, r) => a + r.pnl.brokerage, 0))}</td>
                  <td className="py-2 pr-3 text-right font-mono text-gold">{Cr(rows.reduce((a, r) => a + r.pnl.profit, 0))}</td>
                  <td className="py-2 pr-3"></td>
                  <td className="py-2"></td>
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="text-[11px] text-ink-muted mt-3 leading-snug">
            Each market's P&L at the current <b>{scenario}</b> strategy ({capturePct}% capture). Click a row for the detail & per-market breakdown; toggle <b>Untapped only</b> to see the white-space P&L. Bars scale to the largest pool; all figures recompute when you drag the capture slider.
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
      {strategyOpen && <StrategyModal segment={seg} scenario={scenario} capturePct={capturePct} costMult={sc.costMult} years={sc.years} color={sc.color} onClose={() => setStrategyOpen(false)} />}
    </div>
  );
}

function StrategyModal({ segment: s, scenario, capturePct, costMult, years, color, onClose }: { segment: Segment; scenario: Stance; capturePct: number; costMult: number; years: number; color: string; onClose: () => void }) {
  const st = s.strategy;
  const extra = PLAYBOOK_EXTRA[s.name];
  const pnl = segPnl(s, capturePct, costMult);
  const rows: { icon: string; label: string; value: string }[] = [
    { icon: "🎯", label: "Beachhead — where to start", value: st.beachhead },
    { icon: "📡", label: "Channel — how to distribute", value: st.channel },
    { icon: "🧩", label: "Product — what to sell", value: st.product },
    { icon: "₹", label: "Pricing model", value: st.pricing },
    { icon: "🤝", label: "Partners", value: st.partners },
  ];
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 overflow-y-auto" onClick={onClose}>
      <div className="bg-white rounded-[16px] shadow-deep w-full max-w-2xl my-6 overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-start gap-3" style={{ background: "linear-gradient(135deg, rgba(28,54,135,0.06), rgba(0,135,90,0.06))" }}>
          <span className="text-[22px] leading-none">🎯</span>
          <div className="flex-1">
            <div className="text-[10px] uppercase tracking-wider font-bold text-ink-subtle">Go-to-market strategy</div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-serif text-[18px] font-bold text-navy">{s.name}</h3>
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded text-white" style={{ background: STANCE_COLOR[s.stance] }}>{s.stance} fit</span>
              {s.white && <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-edgreen/15 text-edgreen">Untapped in India</span>}
            </div>
            <div className="text-[11px] text-ink-subtle mt-0.5">Pool ≈ {Cr(s.pool)} · brokerage {s.brokPct}% · cost-to-serve {s.costPct}%</div>
          </div>
          <button onClick={onClose} className="text-ink-subtle hover:text-navy text-[20px] leading-none px-1">✕</button>
        </div>

        <div className="p-5 space-y-4">
          {/* The big bet */}
          {extra && (
            <div className="rounded-xl p-3.5 text-white" style={{ background: `linear-gradient(135deg, ${color}, ${color}cc)` }}>
              <div className="text-[9.5px] uppercase tracking-wider font-bold text-white/80">The big bet</div>
              <div className="text-[14px] font-bold leading-snug mt-0.5">{extra.bigBet}</div>
            </div>
          )}

          {/* The prize at the current strategy — live economics */}
          <div className="rounded-xl border border-navy/15 bg-navy/[0.03] p-3.5">
            <div className="flex items-center justify-between mb-2">
              <div className="text-[10px] uppercase tracking-wider font-bold text-ink-subtle">The prize at {scenario} · {capturePct}% capture</div>
              <span className="text-[9.5px] text-ink-subtle">over ~{years} yrs</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <MiniStat label="Premium" value={Cr(pnl.premium)} tone="navy" />
              <MiniStat label="Brokerage revenue" value={Cr(pnl.brokerage)} tone="green" />
              <MiniStat label={`Profit (${pnl.margin.toFixed(0)}%)`} value={Cr(pnl.profit)} tone="gold" />
            </div>
          </div>

          <p className="text-[12.5px] text-ink-muted leading-snug">{s.scope}</p>

          {/* Why now + Win condition */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {extra && (
              <div className="rounded-xl border border-gold/30 bg-gold-50/50 p-3">
                <div className="text-[10px] uppercase tracking-wider font-bold text-gold flex items-center gap-1.5">⏳ Why now</div>
                <div className="text-[11.5px] text-ink-muted leading-snug mt-1">{extra.whyNow}</div>
              </div>
            )}
            {extra && (
              <div className="rounded-xl border border-edgreen/30 bg-edgreen-50 p-3">
                <div className="text-[10px] uppercase tracking-wider font-bold text-edgreen flex items-center gap-1.5">🏁 Win condition — 12 months</div>
                <div className="text-[11.5px] text-ink-muted leading-snug mt-1">{extra.win}</div>
              </div>
            )}
          </div>

          {/* Unfair advantage (moat) — elevated */}
          <div className="rounded-xl border border-navy/20 bg-navy/[0.04] p-3.5">
            <div className="text-[10px] uppercase tracking-wider font-bold text-navy flex items-center gap-1.5">⚡ Unfair advantage — how we defend it</div>
            <div className="text-[12.5px] text-ink leading-snug mt-1 font-semibold">{st.moat}</div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {rows.map((r) => (
              <div key={r.label} className="rounded-xl border border-[var(--border)] p-3">
                <div className="text-[10px] uppercase tracking-wider font-bold text-ink-subtle flex items-center gap-1.5"><span>{r.icon}</span>{r.label}</div>
                <div className="text-[11.5px] text-ink-muted leading-snug mt-1">{r.value}</div>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="rounded-xl border border-navy/20 bg-navy/[0.03] p-3.5">
              <div className="text-[11px] uppercase tracking-wider font-bold text-navy mb-2">First 3 moves</div>
              <ol className="space-y-1.5">
                {st.moves.map((m, i) => (
                  <li key={i} className="flex gap-2 text-[12px] text-ink-muted leading-snug">
                    <span className="flex-shrink-0 w-5 h-5 rounded-full bg-navy text-white text-[10px] font-bold flex items-center justify-center">{i + 1}</span>
                    <span>{m}</span>
                  </li>
                ))}
              </ol>
            </div>
            <div className="rounded-xl border border-edgreen/20 bg-edgreen-50 p-3.5">
              <div className="text-[11px] uppercase tracking-wider font-bold text-edgreen mb-2">Track these KPIs</div>
              <ul className="space-y-1.5">
                {st.kpis.map((k, i) => (
                  <li key={i} className="flex gap-2 text-[12px] text-ink-muted leading-snug">
                    <span className="text-edgreen font-bold">✓</span>
                    <span>{k}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <p className="text-[10px] text-ink-subtle leading-snug">
            Strategy is an illustrative planning playbook for a broker-led entry (Design / Run / Service). Addressable pool and economics are estimates, not advice; any product needs insurer/reinsurer capacity and IRDAI approval.
          </p>
        </div>
      </div>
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

// Flagship productised play — a creator "business membership" that bundles the
// four risks creators actually face into one subscription, AI-operated. Adapted
// as a planning concept for Edme's Creator Economy entry.
const MEMBERSHIP_PILLARS = [
  { icon: "💰", name: "Income", tone: "green" as const, body: "Daily payout when a hack or wrongful platform suspension stops the creator earning." },
  { icon: "🪞", name: "Identity", tone: "navy" as const, body: "Deepfake & impersonation monitoring, takedown and rapid response." },
  { icon: "⚖️", name: "Legal", tone: "purple" as const, body: "Panel lawyers & defence costs for defamation, copyright and endorsement claims." },
  { icon: "🛡", name: "Scam", tone: "red" as const, body: "Money recovered on phishing, fraud and account-takeover theft." },
];
const MEMBERSHIP_FLOW = [
  { step: "Assess", body: "Score the creator's exposure across the four pillars." },
  { step: "Manage", body: "Monitor identity, accounts & threats continuously." },
  { step: "Insure", body: "One membership wraps cover for all four risks." },
  { step: "Remedy", body: "Takedowns, lawyers & concierge response on an incident." },
  { step: "Benefit", body: "Fast, mostly auto payouts; people approve claims & legal." },
];

function CreatorMembership() {
  const toneCls: Record<string, { ring: string; badge: string; text: string }> = {
    green: { ring: "border-edgreen/25 bg-edgreen-50/50", badge: "bg-edgreen", text: "text-edgreen" },
    navy: { ring: "border-navy/25 bg-navy/[0.04]", badge: "bg-navy", text: "text-navy" },
    purple: { ring: "border-edpurple/25 bg-edpurple/[0.05]", badge: "bg-edpurple", text: "text-edpurple" },
    red: { ring: "border-edred/25 bg-edred-50/50", badge: "bg-edred", text: "text-edred" },
  };
  return (
    <Card>
      <CardHeader
        title="🪐 Flagship Play — Creator Business Membership"
        tag={{ label: "Hero product", tone: "gold" }}
        right={<span className="text-[10.5px] text-ink-subtle">one membership · four pillars · AI-operated</span>}
      />
      <CardBody>
        <div className="rounded-xl p-3.5 text-white mb-3" style={{ background: "linear-gradient(135deg, #1C3687, #00875a)" }}>
          <div className="text-[9.5px] uppercase tracking-wider font-bold text-white/80">The one-line pitch</div>
          <div className="text-[14px] font-bold leading-snug mt-0.5">One membership that secures a creator's entire business — income, identity, legal and scams — not just a policy.</div>
        </div>

        {/* Four pillars */}
        <div className="text-[10px] uppercase tracking-wider font-bold text-ink-subtle mb-2">What the membership covers — 4 pillars</div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {MEMBERSHIP_PILLARS.map((p) => {
            const t = toneCls[p.tone];
            return (
              <div key={p.name} className={`rounded-xl border p-3 ${t.ring}`}>
                <div className="flex items-center gap-2">
                  <span className="text-[18px]">{p.icon}</span>
                  <span className={`text-[13px] font-bold ${t.text}`}>{p.name}</span>
                </div>
                <p className="text-[11.5px] text-ink-muted mt-1.5 leading-snug">{p.body}</p>
              </div>
            );
          })}
        </div>

        {/* Operating flow */}
        <div className="text-[10px] uppercase tracking-wider font-bold text-ink-subtle mt-4 mb-2">How it works — Assess → Manage → Insure → Remedy → Benefit</div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
          {MEMBERSHIP_FLOW.map((f, i) => (
            <div key={f.step} className="rounded-xl border border-[var(--border)] p-2.5 bg-white relative">
              <div className="flex items-center gap-1.5">
                <span className="w-5 h-5 rounded-full bg-navy text-white text-[10px] font-bold flex items-center justify-center flex-shrink-0">{i + 1}</span>
                <span className="text-[12px] font-bold text-navy">{f.step}</span>
              </div>
              <p className="text-[10.5px] text-ink-muted mt-1 leading-snug">{f.body}</p>
            </div>
          ))}
        </div>

        {/* Day one + market + AI */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 mt-4">
          <div className="rounded-xl border border-navy/20 bg-navy/[0.03] p-3">
            <div className="text-[10px] uppercase tracking-wider font-bold text-navy mb-1.5">What a member gets on day one</div>
            <div className="flex flex-wrap gap-1.5">
              {["Membership certificate", "24×7 response team", "Panel lawyers", "Monitoring tools", "Member privileges"].map((x) => (
                <span key={x} className="text-[10.5px] font-semibold text-ink-muted bg-white border border-[var(--border)] rounded-full px-2 py-0.5">{x}</span>
              ))}
            </div>
          </div>
          <div className="rounded-xl border border-gold/30 bg-gold-50/50 p-3">
            <div className="text-[10px] uppercase tracking-wider font-bold text-gold mb-1">The market</div>
            <p className="text-[11.5px] text-ink-muted leading-snug">~20L monetised creators today; target <b className="text-navy">1L members</b>. Extends to founders & freelancers, microdrama producers, creators abroad and creator financial services.</p>
          </div>
          <div className="rounded-xl border border-edgreen/30 bg-edgreen-50 p-3">
            <div className="text-[10px] uppercase tracking-wider font-bold text-edgreen mb-1">AI-operated, human-approved</div>
            <p className="text-[11.5px] text-ink-muted leading-snug">AI runs onboarding, monitoring, support and claim intake. People approve claims and lead legal responses — low cost-to-serve at scale.</p>
          </div>
        </div>

        <p className="text-[10px] text-ink-subtle mt-3 leading-snug">
          Flagship product concept for the Creator Economy entry — a bundled, subscription membership rather than a single policy. Needs insurer/reinsurer capacity and IRDAI approval; figures are planning estimates.
        </p>
      </CardBody>
    </Card>
  );
}

function MiniStat({ label, value, tone }: { label: string; value: string; tone: "navy" | "green" | "red" | "gold" }) {
  const color = { navy: "text-navy", green: "text-edgreen", red: "text-edred", gold: "text-gold" }[tone];
  return (
    <div className="rounded-lg bg-white border border-[var(--border)] px-2.5 py-2">
      <div className="text-[9px] uppercase tracking-wider font-bold text-ink-subtle leading-tight">{label}</div>
      <div className={`font-mono font-bold text-[15px] mt-0.5 ${color}`}>{value}</div>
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
