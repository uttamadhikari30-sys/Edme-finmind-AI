import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { dbMessage } from "@/lib/supabase/message";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/aop/months
 * Body: { fiscal_year, version, lines: [{ unit, pct: [12] }] }, unit null for all verticals
 *
 * Saves the percentages by which new business falls over the months of the AOP. The database checks who may do it,
 * that every row adds up to 100, that nobody else changed them meanwhile, and that the AOP is still open.
 */
export async function POST(req: NextRequest) {
  const supabase = createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });
  const b = (await req.json().catch(() => null)) as { fiscal_year?: string; version?: number; lines?: unknown } | null;
  if (!b?.fiscal_year || !Array.isArray(b.lines)) return NextResponse.json({ error: "The percentages could not be read. Please refresh the page and try again." }, { status: 400 });
  const { data, error } = await supabase.rpc("fn_aop_months_save", { p_fy: b.fiscal_year, p_version: b.version ?? 0, p_lines: b.lines });
  if (error) return NextResponse.json({ error: dbMessage(error, "The percentages were not saved. Please try again.") }, { status: error.code === "42501" ? 403 : 409 });
  revalidatePath("/", "layout"); // every page that shows the AOP by month
  return NextResponse.json({ ok: true, version: data });
}
