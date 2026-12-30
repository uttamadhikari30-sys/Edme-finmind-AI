import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { dbMessage } from "@/lib/supabase/message";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/finance/month-close
 * Body: { period, step: "ready" | "withdrawn" | "closed" | "reopened", note? }
 *
 * Moves a month on, or back. The database checks the books, the role and that whoever
 * signs off is not the person who prepared the month.
 */
export async function POST(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });
  const b = (await req.json().catch(() => null)) as { period?: string; step?: string; note?: string } | null;
  if (!b?.period || !b.step) return NextResponse.json({ error: "The request could not be read. Please refresh the page and try again." }, { status: 400 });
  const { data, error } = await supabase.rpc("fn_month_step", { p_period: b.period, p_step: b.step, p_note: b.note || null });
  if (error) return NextResponse.json({ error: dbMessage(error, "The month was not changed. Please try again.") }, { status: error.code === "42501" ? 403 : 409 });
  revalidatePath("/", "layout");
  return NextResponse.json({ ok: true, months: data });
}
