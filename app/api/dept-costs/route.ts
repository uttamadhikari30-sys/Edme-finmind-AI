import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { DEPARTMENTS } from "@/lib/dept-costs/model";
import { plainError } from "@/lib/dept-costs/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Dept = z.enum(DEPARTMENTS.map((d) => d.id) as [string, ...string[]]);
const Base = { department: Dept, fy: z.string().regex(/^FY 20\d{2}-\d{2}$/), version: z.number().int().min(0) };
const Line = z.object({
  vendor_name: z.string().trim().min(1).max(200),
  expense_head: z.string().trim().min(1).max(200),
  amount_inr: z.number().finite().min(0).max(1e12),
  allocation: z.enum(["common", "mid", "vertical"]),
  business_unit_id: z.string().uuid().nullable(),
  remarks: z.string().max(500).nullable(),
  source_key: z.string().max(600).nullish(),
});
const Actual = { department: Dept, fy: Base.fy };
const Month = z.object({ month: z.number().int().min(1).max(12), version: z.number().int().min(0) });
const Months = z.array(Month).min(1).max(12);
const Note = z.string().max(500).optional();
/** Actual cost: one or more months of a year at once. */
const Monthly = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), ...Actual, months: z.array(Month.extend({ lines: z.array(Line).max(2000) })).min(1).max(12) }),
  z.object({ action: z.enum(["submit", "hod_approve", "approve", "return", "reopen"]), ...Actual, months: Months, note: Note }),
]);
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), ...Base, lines: z.array(Line).max(2000), estimates: z.array(z.object({ key: z.string().min(1).max(600), from_month: z.number().int().min(1).max(12), amount_inr: z.number().finite().min(0).max(1e12) })).max(2000) }),
  z.object({ action: z.literal("submit"), ...Base }),
  z.object({ action: z.enum(["hod_approve", "approve", "return", "reopen"]), ...Base, note: Note }),
]);

/** Every rule (who may act, frozen sheets, stale copies) is enforced in the
 *  database functions; this route only checks the shape of the request. */
export async function POST(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (body?.months) {
    const m = Monthly.safeParse(body);
    if (!m.success) return NextResponse.json({ error: "Some lines are incomplete. Check vendor, expense head and cost." }, { status: 400 });
    const { data, error } = await supabase.rpc("fn_dept_cost_months", { p_department: m.data.department, p_fy: m.data.fy, p_action: m.data.action, p_months: m.data.months, p_note: (m.data as { note?: string }).note ?? null });
    if (error) return NextResponse.json({ error: plainError(error) }, { status: 400 });
    revalidatePath("/", "layout");
    return NextResponse.json({ ok: true, versions: data });
  }
  const parsed = Body.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Some lines are incomplete. Check vendor, expense head and cost." }, { status: 400 });
  const b = parsed.data;
  const key = { p_department: b.department, p_fy: b.fy, p_version: b.version };
  const { data, error } =
    b.action === "save" ? await supabase.rpc("fn_dept_cost_save_sheet", { ...key, p_lines: b.lines, p_estimates: b.estimates })
    : b.action === "submit" ? await supabase.rpc("fn_dept_cost_submit", key)
    : await supabase.rpc("fn_dept_cost_review", { ...key, p_action: b.action, p_note: (b as { note?: string }).note ?? null });
  if (error) return NextResponse.json({ error: plainError(error) }, { status: 400 });
  // Approval and unfreezing change the P&L everywhere it is shown.
  revalidatePath("/", "layout");
  return NextResponse.json({ ok: true, version: b.action === "save" ? data : b.version });
}
