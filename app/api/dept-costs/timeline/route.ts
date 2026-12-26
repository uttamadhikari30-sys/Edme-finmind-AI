import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable();
const Num = z.number().int().min(1).max(28).nullable();
/** Dates for a year's AOP, or days of the month for actuals. */
const Body = z.union([z.object({ submit_day: Num, head_day: Num, cfo_day: Num }), z.object({ fy: z.string().regex(/^FY 20\d{2}-\d{2}$/), submit_by: Day, head_by: Day, cfo_by: Day })]);

/** Who may set dates, and which are allowed, is decided in the database functions. */
export async function POST(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return NextResponse.json({ error: "Enter all three dates." }, { status: 400 });
  const d = b.data as { submit_day?: number; head_day?: number; cfo_day?: number; fy?: string; submit_by?: string; head_by?: string; cfo_by?: string };
  const { error } = d.fy
    ? await supabase.rpc("fn_dept_deadline_set", { p_fy: d.fy, p_submit_by: d.submit_by, p_head_by: d.head_by, p_cfo_by: d.cfo_by })
    : await supabase.rpc("fn_dept_month_days_set", { p_submit: d.submit_day, p_head: d.head_day, p_cfo: d.cfo_day });
  if (error) return NextResponse.json({ error: error.code === "P0001" ? error.message : "The dates could not be saved. Check them and try again." }, { status: 400 });
  revalidatePath("/", "layout");
  return NextResponse.json({ ok: true });
}
