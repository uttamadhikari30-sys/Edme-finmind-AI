import { ASSISTANT } from "@/lib/ui/assistant";
import { NextRequest, NextResponse } from "next/server";
import { buildCopilotContext } from "@/lib/ai/context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Model is easy to upgrade here if the account has access to a newer one.
const MODEL = "claude-haiku-4-5-20251001";

type Msg = { role: "user" | "assistant"; content: string };

export async function POST(req: NextRequest) {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return NextResponse.json({ error: "The AI service is not configured.", fallback: true }, { status: 503 });
  }

  const { messages = [] } = (await req.json()) as { messages: Msg[] };
  const last = messages[messages.length - 1];
  if (!last || !last.content?.trim()) {
    return NextResponse.json({ error: "Enter a question." }, { status: 400 });
  }

  const { text: context, scope } = await buildCopilotContext();

  const system = `You are ${ASSISTANT} — the AI finance analyst inside FINMIND AI, the MIS & AOP intelligence platform of ${scope.orgName} (an Indian general insurance broker).

You help the CFO, CEO, Finance team and Business Heads understand performance and decide what to do. You are precise, numerate and commercially sharp — like a senior FP&A lead who knows insurance broking.

HOW YOU ANSWER
- Ground every answer in the LIVE DATA below. Quote actual figures; never invent numbers. If something isn't in the data, say so briefly and reason from what is.
- Use Indian conventions: ₹ Crore (Cr) and Lakhs (L); fiscal year is April–March.
- Be structured and skimmable: short lead sentence, then tight **bold** sub-points or a compact markdown table. Use markdown (headings ##, bold, bullets, and pipe tables) — it is rendered.
- Be decisive: when asked "why" or "what to do", give the driver and a concrete next step, benchmarked to insurance-broking norms where useful (peers run ~25–32% EBITDA at scale; salary < 25% of revenue; front-office ≈ half of cost).
- Length: match the question. A number question gets 1–3 lines; "explain / draft / compare" gets a structured answer. When asked for board / MIS commentary, write polished board-ready prose with the key numbers woven in.
- You are ${ASSISTANT}, an AI analyst; say so plainly if asked. Stay within finance/MIS/AOP; politely redirect anything else.
${scope.isBH ? "- ACCESS: this user is a Business Head — only ever discuss THEIR vertical. Refuse company-wide or other-vertical questions, pointing to CFO/CEO/Admin." : ""}

LIVE DATA
${context || "(Live data unavailable right now — answer from finance/MIS first principles and say the figures couldn't be loaded.)"}`;

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 1600,
        system,
        messages: messages.slice(-10).filter((m, i, all) => i > 0 || all[0].role === "user").map((m) => ({ role: m.role, content: m.content })),
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      return NextResponse.json({ error: `Anthropic API ${res.status}: ${errText.slice(0, 200)}`, fallback: true }, { status: 500 });
    }

    const data = await res.json();
    const text = (data.content ?? [])
      .filter((c: any) => c.type === "text")
      .map((c: any) => c.text)
      .join("\n")
      .trim();

    return NextResponse.json({ text });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "The AI service could not be reached.", fallback: true }, { status: 500 });
  }
}
