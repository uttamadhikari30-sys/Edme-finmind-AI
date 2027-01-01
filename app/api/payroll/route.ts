import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { payrollError } from "@/lib/payroll/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Amount = z.number().finite().min(0).max(1e12), Year = z.string().regex(/^FY 20\d{2}-\d{2}$/);
const Line = z.object({ allocation: z.enum(["vertical", "mid", "common", "mgmt"]), unit: z.string().uuid().nullable(), fixed: Amount, variable: Amount });
/** A period and all its rows; without lines, what was entered for it is removed. */
const Sheet = z.object({ period: z.string().regex(/^FY 20\d{2}-\d{2}( M(0[1-9]|1[0-2])| EST)?$/), version: z.number().int().min(0), lines: z.array(Line).max(300).nullable() });
/** Months, each with its total as it was on screen. */
const Months = { fy: Year, months: z.array(z.object({ month: z.number().int().min(1).max(12), amount_inr: z.number().finite() })).min(1).max(12), note: z.string().max(500).optional() };
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), sheets: z.array(Sheet).min(1).max(20) }),
  z.object({ action: z.literal("freeze"), ...Months }),
  z.object({ action: z.literal("unfreeze"), ...Months }),
]);

/** Who may enter payroll, and for which period, is decided in the database functions; this route checks the shape of the request. */
export async function POST(req: NextRequest) {
  const supabase = createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Please check the amounts. Each must be zero or more." }, { status: 400 });
  const b = parsed.data;
  const { error } = b.action === "save" ? await supabase.rpc("fn_payroll_save", { p_sheets: b.sheets }) : await supabase.rpc("fn_payroll_freeze", { p_fy: b.fy, p_months: b.months, p_freeze: b.action === "freeze", p_note: b.note ?? null });
  if (error) return NextResponse.json({ error: payrollError(error) }, { status: 400 });
  // The AOP of this year and a freeze change the P&L everywhere it is shown.
  revalidatePath("/", "layout");
  return NextResponse.json({ ok: true });
}
