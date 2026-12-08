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

Format your response as a JSON array of objects:
[
  { "icon": "💡|⚠️|🎯|📊|🛡|💰", "tone": "good|warn|info|opportunity", "title": "short headline", "body": "the insight + suggested action" }
]

Tone guide:
- 💡 good: positive trend / above benchmark
- ⚠️ warn: below benchmark / risk
- 🎯 opportunity: untapped potential
- 📊 info: neutral observation
- 🛡 protective: compliance / risk-mitigation
- 💰 cash: liquidity / working capital

Return ONLY valid JSON. No prose, no markdown fences.`;

const FALLBACK_INSIGHTS: Record<string, any[]> = {
  dashboard: [
    { icon: "📊", tone: "info", title: "EBITDA margin tracking", body: "Indian insurance brokers average 25–32% EBITDA margin. Watch overhead allocation across verticals." },
    { icon: "🎯", tone: "opportunity", title: "Diversify vertical mix", body: "Keep no single vertical above 35% of revenue to avoid IRDAI concentration risk." },
    { icon: "💰", tone: "info", title: "Working capital discipline", body: "Receivables > 60 days drains liquidity. Push BHs to follow up on M+1 collections." },
  ],
  pl: [
    { icon: "📊", tone: "info", title: "Direct vs indirect cost mix", body: "Front-office cost should be ~50% of total cost; mid-office + support together ~30%. Check the bucket split." },
    { icon: "⚠️", tone: "warn", title: "Salary cost watch", body: "Salary > 25% of revenue is a red flag in broking. Push for revenue-share allocation across verticals." },
  ],
  "admin-expenses": [
    { icon: "📊", tone: "info", title: "Admin overhead benchmark", body: "Industry median is 12% of revenue. Above 15% indicates rent/marketing/travel running hot." },
    { icon: "🎯", tone: "opportunity", title: "Vendor consolidation", body: "Negotiate annual contracts for printing, IT, travel to recover 8–12% from admin spend." },
  ],
  "salary-costs": [
    { icon: "📊", tone: "info", title: "Salary as % of revenue", body: "Healthy bracket: 18–25%. Above 25% suggests headcount expansion outpacing revenue growth." },
    { icon: "🛡", tone: "protective", title: "Mid-office scaling", body: "Mid-office headcount should grow with policies per employee, not total team size." },
  ],
  vertical: [
    { icon: "🎯", tone: "opportunity", title: "Top vertical concentration", body: "If top vertical > 35% of revenue, reduce concentration risk by investing in fastest-growing BHs." },
    { icon: "💡", tone: "good", title: "Renewal cycle", body: "Corporate Q3 (Oct–Dec) drives 40%+ of renewals. Front-load BH effort." },
  ],
  "cash-flow": [
    { icon: "💰", tone: "info", title: "Operating cash conversion", body: "EBITDA-to-cash should be > 80%. Adjustments for WC + tax explain the gap." },
    { icon: "🛡", tone: "protective", title: "Cash buffer", body: "Maintain 1.5× monthly opex as cash reserves for broker operations stability." },
  ],
  vpb: [
    { icon: "💡", tone: "good", title: "Pool sizing", body: "VPB pool at 4.2% of revenue is industry-standard. Track payouts against EBITDA so stretch never erodes margin." },
    { icon: "🎯", tone: "opportunity", title: "Tier ladder design", body: "Stretch >110% should reward 1.25× — drives outsized behaviour from top BHs." },
  ],
  "le-forecast": [
    { icon: "📊", tone: "info", title: "Forecast quality", body: "3-month moving average is solid for run-rate. Strip one-time wins from base for cleaner LE." },
    { icon: "🎯", tone: "opportunity", title: "H2 push", body: "Q3 (Oct–Dec) corporate renewals + Q4 (Jan–Mar) new business = biggest LE upside window." },
  ],
  mom: [
    { icon: "📊", tone: "info", title: "Phasing discipline", body: "Flag any month where actual swings >15% from AOP phasing — usually a timing issue or a slipped renewal." },
    { icon: "🎯", tone: "opportunity", title: "Run-rate check", body: "If YTD run-rate beats AOP, pull forward Q4 pipeline; if behind, re-phase the back half now." },
  ],
  "budget-aop": [
    { icon: "🎯", tone: "opportunity", title: "Stretch vs commit", body: "Hold a committed AOP and a +10% stretch. Board approves commit; BHs chase stretch for VPB." },
    { icon: "⚠️", tone: "warn", title: "Cost creep", body: "Keep total cost growth below revenue growth so EBITDA margin expands year on year." },
  ],
  variance: [
    { icon: "⚠️", tone: "warn", title: "Adverse variance focus", body: "Chase the 3 largest adverse revenue variances first — 80% of the gap usually sits in a few accounts." },
    { icon: "📊", tone: "info", title: "Favourable cost = real?", body: "A favourable cost variance can be a timing lag. Confirm accruals before calling it a saving." },
  ],
  clients: [
    { icon: "🎯", tone: "opportunity", title: "Cross-sell base", body: "Single-product clients are your fastest growth. Target one new line per top-20 account this year." },
    { icon: "🛡", tone: "protective", title: "Retention risk", body: "Clients with falling brokerage YoY are churn signals — schedule a renewal review before expiry." },
  ],
  "client-movement": [
    { icon: "⚠️", tone: "warn", title: "Win-back lost book", body: "Lost clients carried real brokerage. Assign owners to the top lapsed accounts for a win-back push." },
    { icon: "💡", tone: "good", title: "New-addition momentum", body: "Document what won the new accounts and replicate the pitch across the vertical." },
  ],
  "market-opportunity": [
    { icon: "🎯", tone: "opportunity", title: "Specialty first", body: "Specialty/parametric carries the highest brokerage %. Launch 2–3 reinsurer-backed lines to lift blended margin." },
    { icon: "⚠️", tone: "warn", title: "Hedge the commission caps", body: "IRDAI caps hit motor/health. Move mix toward fee, subscription and embedded where caps don't bite." },
    { icon: "💡", tone: "good", title: "AI lowers cost-to-serve", body: "Automate onboarding, monitoring and claim intake; keep people on approvals to cut cost per policy 20–30%." },
    { icon: "🎯", tone: "opportunity", title: "Embedded scale", body: "SME & marketplace embedded covers scale via APIs with low acquisition cost — target one anchor partner per quarter." },
  ],
  "debtors-payables": [
    { icon: "⚠️", tone: "warn", title: "Chase 90+ first", body: "90+ day receivables are the highest write-off risk. Escalate those to the RI/Corporate lead this week." },
    { icon: "💰", tone: "cash", title: "DSO discipline", body: "Every 5 days of DSO reduction frees working capital. Target < 45 days across Corporate and RI books." },
    { icon: "🎯", tone: "opportunity", title: "Prioritise by value", body: "Collect the top 5 outstanding accounts to clear the bulk of exposure fast — focus effort, not volume." },
  ],
  "aop-builder": [
    { icon: "🎯", tone: "opportunity", title: "Pipeline conversion", body: "Lift new-business pipeline above the 60% threshold to convert it into committed brokerage before freeze." },
    { icon: "💡", tone: "good", title: "Renewal base", body: "Price renewals at last year's premium × 1.1 minimum. Renewal brokerage always counts toward AOP." },
    { icon: "📊", tone: "info", title: "Growth benchmark", body: "Indian brokers target 15–20% YoY brokerage growth. Check your plan's growth vs last year's actuals." },
    { icon: "🛡", tone: "protective", title: "Client concentration", body: "No single client should exceed 15% of your vertical's brokerage. Spread the book to de-risk." },
    { icon: "💰", tone: "info", title: "Cost-to-income", body: "Keep your own cost (hiring + direct) under 45% of committed brokerage so overhead still leaves a healthy margin." },
  ],
  "behind-target": [
    { icon: "⚠️", tone: "warn", title: "Close the gap on renewals first", body: "Pull forward every renewal due in the next 60 days — renewal brokerage is the fastest, highest-certainty way to recover the shortfall." },
    { icon: "🎯", tone: "opportunity", title: "Convert pipeline above 60%", body: "Push near-closure new-business deals past the 60% conversion mark so they count — focus the team on the 3 largest by brokerage." },
    { icon: "💰", tone: "cash", title: "Cross-sell the top 10 accounts", body: "Add one new line (health, cyber, D&O) to your biggest clients — fastest incremental brokerage with no acquisition cost." },
    { icon: "🛡", tone: "protective", title: "Protect the base", body: "Don't chase the gap by discounting — a lost renewal costs more than a delayed new deal. Lock the existing book first." },
    { icon: "📊", tone: "info", title: "Re-phase the back half", body: "Rebuild the monthly plan at the higher run-rate needed, and review it weekly against actuals so the gap can't widen unseen." },
  ],
  "insurance-market": [
    { icon: "🎯", tone: "opportunity", title: "Ride the health & cyber wave", body: "Non-life is health-led at +13% and cyber is the fastest-growing global line — tilt new business toward both." },
    { icon: "⚠️", tone: "warn", title: "Low penetration, high headroom", body: "India is at 3.7% of GDP vs ~6.8% global — under-penetration is the structural growth tailwind; chase first-time buyers." },
    { icon: "🛡", tone: "protective", title: "Track IRDAI conduct norms", body: "Solvency (150%) and fair-value conduct rules are tightening. Keep product and disclosure practices audit-ready." },
    { icon: "📊", tone: "info", title: "Reinsurance capacity is ample", body: "Record RI capital (US$630bn+) keeps capacity soft — a good window to place specialty and parametric programmes." },
  ],
  "aop-playbook": [
    { icon: "🎯", tone: "opportunity", title: "Reward the aggressive growers", body: "Owners planning >18% growth carry the upside — make sure their pipeline and hiring back the stance before you bank it." },
    { icon: "⚠️", tone: "warn", title: "Stress-test the conservative base", body: "Conservative verticals (<5% growth) are safe but dilute the company target — probe for pull-forward or cross-sell upside." },
    { icon: "💰", tone: "cash", title: "Guard the margin", body: "Keep blended own-cost under ~35% of committed brokerage so a cost or revenue slip doesn't erase company operating profit." },
    { icon: "📊", tone: "info", title: "Watch concentration", body: "No single owner should drive an outsized share of company profit — a shortfall there puts the whole AOP at risk." },
  ],
  "product-lab": [
    { icon: "🎯", tone: "opportunity", title: "Lead with a parametric hero", body: "An instant, no-claim-form payout (UPI scam, flight delay, weather) is the viral wedge — launch one hero SKU first." },
    { icon: "🛡", tone: "protective", title: "Capacity before launch", body: "Every concept needs reinsurer capacity and IRDAI product approval — line those up before you build distribution." },
    { icon: "💰", tone: "cash", title: "Own the embedded placement", body: "Embed at the point of need (checkout, booking, payout) — it's the lowest-acquisition-cost channel and a defensible moat." },
  ],
  "distribution-playbook": [
    { icon: "🎯", tone: "opportunity", title: "Hit the fastest-payback markets first", body: "Rank markets by payback on the cost-to-hit — Distributor-AI, SME embedded and EV/solar recover entry cost quickest." },
    { icon: "💰", tone: "cash", title: "Embedded is the biggest motion", body: "Point-of-need embedded placement carries the most markets and income — lead with it, then layer aggregator-led and programme lines." },
    { icon: "⚠️", tone: "warn", title: "Caps favour tech-led distribution", body: "IRDAI commission caps crush high-cost channels — lowest cost-to-serve per policy is the durable edge." },
    { icon: "🛡", tone: "protective", title: "Programme lines need capacity first", body: "Specialty and white-space lines (space, green hydrogen, drone) each need reinsurer capacity and IRDAI approval before distribution." },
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
