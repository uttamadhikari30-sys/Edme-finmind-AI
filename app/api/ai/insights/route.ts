import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type InsightRequest = {
  page: string;
  context: Record<string, any>;
  language?: "en" | "hi" | "mr";
};

const INSIGHT_PROMPT_SYSTEM = `You are FINMIND AI's strategic intelligence layer for Edme Insurance Brokers Limited — an Indian general insurance broking company.

Your job: read the page context the user is looking at, compare to insurance-broking industry benchmarks, and surface 3–5 short, ACTIONABLE insights.

Each insight must be:
- Specific (quote actual numbers from the context)
- Industry-grounded (compare to Indian insurance broker peers: 25–32% EBITDA margin, 70% expense ratio, 22% salary-to-revenue, 12% admin overhead, 18% PAT margin, ₹25L revenue/HC)
- Actionable (suggest a next step, not just an observation)
- Under 25 words each
- Written in formal, professional finance language: no slang, no exclamation marks, no emoji

Format your response as a JSON array of objects:
[
  { "tone": "good|warn|info|opportunity|protective|cash", "title": "short headline", "body": "the insight + suggested action" }
]

Tone guide:
- good: positive trend / above benchmark
- warn: below benchmark / risk
- opportunity: untapped potential
- info: neutral observation
- protective: compliance / risk-mitigation
- cash: liquidity / working capital

Return ONLY valid JSON. No prose, no markdown fences.`;

const FALLBACK_INSIGHTS: Record<string, any[]> = {
  dashboard: [
    { tone: "info", title: "EBITDA margin tracking", body: "Indian insurance brokers average 25–32% EBITDA margin. Review overhead allocation across verticals." },
    { tone: "opportunity", title: "Diversify vertical mix", body: "Keep no single vertical above 35% of revenue to avoid IRDAI concentration risk." },
    { tone: "info", title: "Working capital discipline", body: "Receivables > 60 days reduce liquidity. Business Heads should follow up collections in the following month." },
  ],
  pl: [
    { tone: "info", title: "Direct vs indirect cost mix", body: "Front-office cost should be ~50% of total cost; mid-office + support together ~30%. Check the bucket split." },
    { tone: "warn", title: "Payroll cost review", body: "Payroll above 25% of revenue requires review. Consider revenue-share allocation across verticals." },
  ],
  "admin-expenses": [
    { tone: "info", title: "Administrative overhead benchmark", body: "Industry median is 12% of revenue. Above 15% indicates rent/marketing/travel above benchmark." },
    { tone: "opportunity", title: "Vendor consolidation", body: "Negotiate annual contracts for printing, IT, travel to recover 8–12% from admin spend." },
  ],
  "salary-costs": [
    { tone: "info", title: "Salary as % of revenue", body: "Healthy bracket: 18–25%. Above 25% suggests headcount expansion outpacing revenue growth." },
    { tone: "protective", title: "Mid-office scaling", body: "Mid-office headcount should grow with policies per employee, not total team size." },
  ],
  vertical: [
    { tone: "opportunity", title: "Top vertical concentration", body: "If top vertical > 35% of revenue, reduce concentration risk by investing in the fastest-growing verticals." },
    { tone: "good", title: "Renewal cycle", body: "Corporate Q3 (Oct–Dec) drives 40%+ of renewals. Begin client outreach early in the quarter." },
  ],
  "cash-flow": [
    { tone: "info", title: "Operating cash conversion", body: "EBITDA-to-cash should be > 80%. Adjustments for WC + tax explain the gap." },
    { tone: "protective", title: "Cash buffer", body: "Maintain 1.5× monthly opex as cash reserves for broker operations stability." },
  ],
  vpb: [
    { tone: "good", title: "Pool sizing", body: "VPB pool at 4.2% of revenue is industry-standard. Track payouts against EBITDA to protect margin." },
    { tone: "opportunity", title: "Tier structure", body: "Stretch >110% can be rewarded at 1.25× to recognise the strongest performance." },
  ],
  "le-forecast": [
    { tone: "info", title: "Forecast quality", body: "3-month moving average is a reliable basis for the run rate. Exclude one-time income from the base for a more accurate estimate." },
    { tone: "opportunity", title: "Second-half opportunity", body: "Q3 (Oct–Dec) corporate renewals + Q4 (Jan–Mar) new business offer the largest scope to exceed the estimate." },
  ],
  mom: [
    { tone: "info", title: "Phasing discipline", body: "Review any month where actual differs from AOP phasing by more than 15%; the usual causes are timing or a delayed renewal." },
    { tone: "opportunity", title: "Run-rate check", body: "If the year-to-date run rate exceeds AOP, advance the Q4 pipeline; if below, revise the phasing of the second half." },
  ],
  "budget-aop": [
    { tone: "opportunity", title: "Committed and stretch AOP", body: "Hold a committed AOP and a +10% stretch. The Board approves the committed AOP; variable pay is linked to the stretch target." },
    { tone: "warn", title: "Cost growth", body: "Keep total cost growth below revenue growth so EBITDA margin expands year on year." },
  ],
  variance: [
    { tone: "warn", title: "Adverse variance focus", body: "Address the three largest adverse revenue variances first; most of the shortfall is usually in a few accounts." },
    { tone: "info", title: "Validate favourable cost variance", body: "A favourable cost variance can be a timing lag. Confirm accruals before recognising a saving." },
  ],
  clients: [
    { tone: "opportunity", title: "Cross-sell base", body: "Single-product clients offer the fastest growth. Target one new line per top-20 account this year." },
    { tone: "protective", title: "Retention risk", body: "Clients with falling brokerage YoY are at risk of attrition; schedule a renewal review before expiry." },
  ],
  "client-movement": [
    { tone: "warn", title: "Recover lapsed clients", body: "Assign an owner to each of the largest lapsed accounts and begin recovery discussions." },
    { tone: "good", title: "New client momentum", body: "Document the factors that secured new accounts and apply them across the vertical." },
  ],
  "market-opportunity": [
    { tone: "opportunity", title: "Specialty first", body: "Specialty/parametric carries the highest brokerage %. Launch 2–3 reinsurer-backed lines to lift blended margin." },
    { tone: "warn", title: "Manage commission cap exposure", body: "IRDAI caps hit motor/health. Move mix toward fee, subscription and embedded where caps do not apply." },
    { tone: "good", title: "AI lowers cost-to-serve", body: "Automate onboarding, monitoring and claim intake; keep people on approvals to cut cost per policy 20–30%." },
    { tone: "opportunity", title: "Embedded scale", body: "SME & marketplace embedded covers scale via APIs with low acquisition cost — target one anchor partner per quarter." },
  ],
  "debtors-payables": [
    { tone: "warn", title: "Prioritise receivables over 90 days", body: "Receivables over 90 days carry the highest write-off risk. Escalate them to the Corporate and Reinsurance leads." },
    { tone: "cash", title: "DSO discipline", body: "Every 5 days of DSO reduction frees working capital. Target < 45 days across Corporate and Reinsurance." },
    { tone: "opportunity", title: "Prioritise by value", body: "Collect the top 5 outstanding accounts to reduce most of the exposure quickly." },
  ],
  "aop-builder": [
    { tone: "opportunity", title: "Pipeline conversion", body: "Lift new-business pipeline above the 60% threshold to convert it into committed brokerage before freeze." },
    { tone: "good", title: "Renewal base", body: "Price renewals at last year's premium × 1.1 minimum. Renewal brokerage always counts toward AOP." },
    { tone: "info", title: "Growth benchmark", body: "Indian brokers target 15–20% YoY brokerage growth. Check your plan's growth vs last year's actuals." },
    { tone: "protective", title: "Client concentration", body: "No single client should exceed 15% of your vertical's brokerage. Diversify to reduce risk." },
    { tone: "info", title: "Cost-to-income", body: "Keep your own cost (hiring + direct) under 45% of committed brokerage to maintain an adequate margin after overhead." },
  ],
  "behind-target": [
    { tone: "warn", title: "Recover through renewals first", body: "Advance discussions on renewals due in the next 60 days; renewal brokerage is the most certain way to recover the shortfall." },
    { tone: "opportunity", title: "Convert pipeline above 60%", body: "Advance new business close to completion beyond the 60% conversion threshold, starting with the three largest by brokerage." },
    { tone: "cash", title: "Cross-sell the top 10 accounts", body: "Offer one additional line (health, cyber or D&O) to the largest clients for incremental brokerage without acquisition cost." },
    { tone: "protective", title: "Protect the base", body: "Avoid discounting to recover the shortfall. A lost renewal costs more than delayed new business; secure existing clients first." },
    { tone: "info", title: "Revise second-half phasing", body: "Rebuild the monthly plan at the required run rate and review it weekly against actual." },
  ],
  "insurance-market": [
    { tone: "opportunity", title: "Health and cyber growth", body: "Non-life is health-led at +13% and cyber is the fastest-growing global line; prioritise new business in both." },
    { tone: "warn", title: "Low penetration, significant potential", body: "India is at 3.7% of GDP vs ~6.8% global; low penetration supports long-term growth, particularly among first-time buyers." },
    { tone: "protective", title: "Track IRDAI conduct norms", body: "Solvency (150%) and fair-value conduct rules are tightening. Keep product and disclosure practices audit-ready." },
    { tone: "info", title: "Reinsurance capacity is ample", body: "Record RI capital (US$630bn+) supports available capacity, a favourable period to place specialty and parametric programmes." },
  ],
  "aop-playbook": [
    { tone: "opportunity", title: "Validate high-growth plans", body: "Owners planning >18% growth carry the most upside; confirm that pipeline and hiring support the plan." },
    { tone: "warn", title: "Stress-test the conservative base", body: "Conservative verticals (<5% growth) carry low risk but reduce the company growth rate; review scope for early renewals and cross-sell." },
    { tone: "cash", title: "Protect the margin", body: "Keep blended own-cost under ~35% of committed brokerage to protect company operating profit from cost or revenue variances." },
    { tone: "info", title: "Concentration risk", body: "No single owner should drive an outsized share of company profit — a shortfall there puts the whole AOP at risk." },
  ],
  "product-lab": [
    { tone: "opportunity", title: "Lead with a parametric product", body: "An instant, no-claim-form payout (UPI scam, flight delay, weather) offers a clear customer benefit; launch one lead product first." },
    { tone: "protective", title: "Capacity before launch", body: "Every concept needs reinsurer capacity and IRDAI product approval; secure both before building distribution." },
    { tone: "cash", title: "Own the embedded placement", body: "Embed at the point of need (checkout, booking, payout); this channel has the lowest acquisition cost and is difficult to replicate." },
  ],
  "distribution-playbook": [
    { tone: "opportunity", title: "Prioritise markets with the shortest payback", body: "Rank markets by payback on the entry cost — Distributor-AI, SME embedded and EV/solar recover entry cost quickest." },
    { tone: "cash", title: "Embedded distribution has the largest scale", body: "Point-of-need embedded placement carries the most markets and income; begin here, then add aggregator-led and programme lines." },
    { tone: "warn", title: "Caps favour tech-led distribution", body: "IRDAI commission caps reduce the viability of high-cost channels; the lowest cost to serve per policy is a lasting advantage." },
    { tone: "protective", title: "Programme lines need capacity first", body: "Specialty and white-space lines (space, green hydrogen, drone) each need reinsurer capacity and IRDAI approval before distribution." },
  ],
};

export async function POST(req: NextRequest) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  const { page, context, language = "en" } = (await req.json()) as InsightRequest;

  // Without API key → return rule-based fallback insights for the page
  if (!apiKey) {
    return NextResponse.json({
      insights: FALLBACK_INSIGHTS[page] ?? FALLBACK_INSIGHTS.dashboard,
      source: "rule-based",
    });
  }

  const langInstr = {
    en: "Respond in English.",
    hi: "Respond in Hindi (Devanagari). Keep technical terms (Revenue, EBITDA, AOP, PAT, VPB) in English.",
    mr: "Respond in Marathi (Devanagari). Keep technical terms in English.",
  }[language];

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 800,
        system: INSIGHT_PROMPT_SYSTEM + "\n\n" + langInstr,
        messages: [
          {
            role: "user",
            content: `Page: ${page}\n\nContext (live data):\n${JSON.stringify(context, null, 2)}`,
          },
        ],
      }),
    });

    if (!res.ok) {
      return NextResponse.json({
        insights: FALLBACK_INSIGHTS[page] ?? FALLBACK_INSIGHTS.dashboard,
        source: "rule-based-fallback",
      });
    }

    const data = await res.json();
    const text = (data.content ?? [])
      .filter((c: any) => c.type === "text")
      .map((c: any) => c.text)
      .join("\n")
      .trim();

    // Strip ```json fences if Claude adds them
    const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
    try {
      const parsed = JSON.parse(cleaned);
      if (Array.isArray(parsed)) {
        return NextResponse.json({ insights: parsed, source: "claude" });
      }
    } catch {
      // Parsing failed — fall through to fallback
    }

    return NextResponse.json({
      insights: FALLBACK_INSIGHTS[page] ?? FALLBACK_INSIGHTS.dashboard,
      source: "rule-based-fallback",
    });
  } catch {
    return NextResponse.json({
      insights: FALLBACK_INSIGHTS[page] ?? FALLBACK_INSIGHTS.dashboard,
      source: "rule-based-fallback",
    });
  }
}
