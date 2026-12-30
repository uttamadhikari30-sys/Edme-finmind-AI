import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { dbMessage } from "@/lib/supabase/message";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/aop/targets
 * Body: { fiscal_year, version, revenue, ebitda, lines: [{ unit, revenue }], issue }
 *
 * Saves the company target and its split over the verticals. The database checks who may do
 * it, that nobody else changed it meanwhile, and that an issued target is fully allocated.
 */
export async function POST(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });
  const b = (await req.json().catch(() => null)) as { fiscal_year?: string; version?: number; revenue?: number; ebitda?: number; lines?: unknown; issue?: boolean } | null;
  if (!b?.fiscal_year || !Array.isArray(b.lines)) return NextResponse.json({ error: "The request could not be read. Please refresh the page and try again." }, { status: 400 });
  const { data, error } = await supabase.rpc("fn_aop_targets_save", { p_fy: b.fiscal_year, p_version: b.version ?? 0, p_revenue: b.revenue, p_ebitda: b.ebitda, p_lines: b.lines, p_issue: b.issue === true });
  if (error) return NextResponse.json({ error: dbMessage(error, "The targets were not saved. Please try again.") }, { status: error.code === "42501" ? 403 : 409 });
  return NextResponse.json({ ok: true, version: data });
}
