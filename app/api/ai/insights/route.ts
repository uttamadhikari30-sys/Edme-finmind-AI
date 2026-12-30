import { NextRequest, NextResponse } from "next/server";
import { askClaude } from "@/lib/ai/claude";
import { guidanceFor, TONES } from "@/lib/ai/guidance";
import { refuseNonMember } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const SYSTEM = `You are the finance analyst inside FINMIND AI, the MIS and AOP platform of Edme Insurance Brokers Limited, an Indian general insurance broker.

Your job: read the figures of the page the user is looking at and write 3 to 5 short, actionable insights.

Each insight has a tone, a title (a short headline) and a body (the insight and the suggested action). The body must be:
- Specific: quote the actual figures from the context
- Grounded only in that context: compare actual with AOP, with the Latest Estimate, between months and between verticals. The platform holds no industry data, so never state an industry average, a peer figure, a typical ratio or a regulatory limit. Where the context marks figures as sample or estimated, say so
- Actionable: suggest a next step, not just an observation
- Under 25 words
- Written in formal, professional finance English: no slang, no exclamation marks, no emoji

Tone guide:
- good: ahead of AOP, or improving
- warn: behind AOP, or a risk
- opportunity: untapped potential
- info: neutral observation
- protective: compliance or risk mitigation
- cash: liquidity or working capital`;

const text = { type: "string" };
const SCHEMA = {
  type: "object",
  properties: {
    insights: {
      type: "array",
      items: {
        type: "object",
        properties: { tone: { type: "string", enum: TONES }, title: text, body: text },
        required: ["tone", "title", "body"],
        additionalProperties: false,
      },
    },
  },
  required: ["insights"],
  additionalProperties: false,
};

export async function POST(req: NextRequest) {
  const refused = await refuseNonMember();
  if (refused) return refused;

  const { page, context } = ((await req.json().catch(() => null)) ?? {}) as { page?: string; context?: Record<string, any> };
  const facts = JSON.stringify(context ?? {}, null, 2);
  if (typeof page !== "string" || facts.length > 40_000) return NextResponse.json({ error: "The request could not be read. Please reload the page." }, { status: 400 });

  // Without the AI service, or without a finished answer from it, the card shows general guidance.
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (apiKey) {
    try {
      const answer = await askClaude({
        apiKey,
        system: SYSTEM,
        schema: SCHEMA,
        maxTokens: 4000,
        messages: [{ role: "user", content: `Page: ${page.slice(0, 60)}\n\nContext (live data):\n${facts}` }],
      });
      const insights = answer.stop === "finished" ? JSON.parse(answer.text).insights : [];
      if (insights?.length) return NextResponse.json({ insights, source: "claude" });
    } catch (e) {
      console.error("insights", e);
    }
  }
  return NextResponse.json({ insights: guidanceFor(page), source: "guidance" });
}
