import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.discriminatedUnion("do", [
  z.object({ do: z.literal("submit"), unit: z.string().uuid(), cause: z.string().max(40), reason: z.string().max(2000), action: z.string().max(2000), amount: z.number().finite().min(0), by: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(), clients: z.array(z.string().uuid()).max(100).optional() }),
  z.object({ do: z.literal("decide"), id: z.string().uuid(), approve: z.boolean(), note: z.string().max(1000).optional() }),
  z.object({ do: z.literal("settings"), limit: z.number().finite(), days: z.number().int() }),
]);

/** Shortfall explanations, their review and the limit. Who may do what, and every
 *  figure, is decided in the database (migrations 023 and 024), which also keeps the record. */
export async function POST(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Please complete every field and try again." }, { status: 400 });
  const b = parsed.data;

  const { data, error } =
    b.do === "submit" ? await supabase.rpc("fn_variance_submit", { p_bu: b.unit, p_cause: b.cause, p_reason: b.reason, p_action: b.action, p_amount: b.amount, p_by: b.amount > 0 ? b.by : null, p_clients: b.amount > 0 ? b.clients ?? [] : [] })
    : b.do === "decide" ? await supabase.rpc("fn_variance_decide", { p_id: b.id, p_approve: b.approve, p_note: b.note ?? null })
    : await supabase.rpc("fn_variance_rule_set", { p_limit: b.limit, p_days: b.days });
  if (!error) return NextResponse.json({ ok: true, status: data ?? null });
  // P0001 and 42501 carry a sentence written for the reader; anything else is ours to look into.
  const ours = error.code === "P0001" || (error.code === "42501" && !/permission denied/i.test(error.message));
  if (!ours) console.error("variance", b.do, error);
  return NextResponse.json({ error: ours ? error.message : "This could not be saved. Please refresh the page and try again." }, { status: error.code === "42501" ? 403 : ours ? 409 : 500 });
}
