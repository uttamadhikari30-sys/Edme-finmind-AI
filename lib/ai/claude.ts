/** The one request behind both AI features: the assistant and the insights cards.
 *  The model thinks before it answers. That counts toward `max_tokens` and comes back as a
 *  block of its own, so the limit leaves room for it and only the text blocks are read. */
const MODEL = "claude-haiku-5-5";

/** A key that the service refuses stays refused until it is replaced, and that starts the app anew. So it is asked again
 *  only after ten minutes, and until then nobody waits for it. */
let refusedUntil = 0;
/** The key, or undefined while there is no service to ask. */
export const aiKey = (): string | undefined => (Date.now() < refusedUntil ? undefined : process.env.ANTHROPIC_API_KEY || undefined);

export type AiMessage = { role: "user" | "assistant"; content: string };
export type AiAnswer = { text: string; stop: "finished" | "declined" | "cut short" };

export async function askClaude(o: { apiKey: string; system: string; messages: AiMessage[]; maxTokens: number; schema?: object }): Promise<AiAnswer> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "x-api-key": o.apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: o.maxTokens,
      output_config: { effort: "medium", ...(o.schema && { format: { type: "json_schema", schema: o.schema } }) },
      system: o.system,
      messages: o.messages,
    }),
    signal: AbortSignal.timeout(50_000), // the routes themselves end after 60 seconds
  });
  if (res.status === 401 || res.status === 403) refusedUntil = Date.now() + 600_000;
  if (!res.ok) throw new Error(`AI service ${res.status}: ${(await res.text()).slice(0, 300)}`);

  const data = await res.json();
  if (data.stop_reason === "refusal") return { text: "", stop: "declined" };
  const text = (data.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("\n").trim();
  return { text, stop: data.stop_reason === "end_turn" ? "finished" : "cut short" };
}
