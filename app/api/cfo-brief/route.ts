import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/cfo-brief
 * Body: { headline: string, sections: {heading, body}[] }
 *
 * Rewrites the deterministic board brief into polished, flowing board
 * commentary using Claude — strictly from the facts supplied (no new numbers).
 * If ANTHROPIC_API_KEY is absent, returns fallback:true so the UI keeps the
 * deterministic version.
 */
export async function POST(req: NextRequest) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  const { headline, sections } = (await req.json()) as {
    headline: string;
    sections: { heading: string; body: string }[];
  };

  if (!apiKey) {
    return NextResponse.json({ fallback: true, error: "ANTHROPIC_API_KEY not configured" }, { status: 503 });
  }

  const facts = [headline, ...(sections ?? []).map((s) => `${s.heading}: ${s.body}`)].join("\n");

  const system = `You are the CFO's board-commentary writer for Edme Insurance Brokers Limited (an Indian insurance broker; fiscal year April–March; figures in Lakhs/Crores).
Rewrite the supplied facts into crisp, confident board commentary.
STRICT RULES:
- Use ONLY the numbers and facts given. Never invent figures.
- Keep Indian conventions (Lakh/Cr, ₹).
- Output 4 short paragraphs with these bold headings on their own line: **Headline**, **Revenue & growth**, **Profitability**, **Outlook & watch list**.
- Tone: measured, board-room, decisive. No bullet lists. ~160 words total.`;

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: "claude-haiku-4-5-20251001",
        max_tokens: 500,
        system,
        messages: [{ role: "user", content: `Facts:\n${facts}` }],
      }),
    });
    if (!res.ok) {
      const t = await res.text();
      return NextResponse.json({ fallback: true, error: `Anthropic ${res.status}: ${t.slice(0, 160)}` }, { status: 500 });
    }
    const data = await res.json();
    const text = (data.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n").trim();
    return NextResponse.json({ text });
  } catch (e: any) {
    return NextResponse.json({ fallback: true, error: e?.message ?? "Network error" }, { status: 500 });
  }
}
