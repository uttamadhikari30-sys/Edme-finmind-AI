import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { DEPARTMENTS, isSheet } from "@/lib/dept-costs/model";
import { plainError } from "@/lib/dept-costs/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Dept = z.enum(DEPARTMENTS.map((d) => d.id) as [string, ...string[]]);
/** A department, or the Sales Team sheet of a vertical. */
const Sheet = z.string().refine(isSheet);
const Base = { department: Sheet, fy: z.string().regex(/^FY 20\d{2}-\d{2}$/), version: z.number().int().min(0) };
const Line = z.object({
  vendor_name: z.string().trim().min(1).max(200),
  expense_head: z.string().trim().min(1).max(200),
  amount_inr: z.number().finite().min(0).max(1e12),
  allocation: z.enum(["common", "mid", "vertical"]),
  business_unit_id: z.string().uuid().nullable(),
  remarks: z.string().max(500).nullable(),
  source_key: z.string().max(600).nullish(),
});
const Note = z.string().max(500).optional();
const Amount = z.number().finite().min(0).max(1e12), Month = z.number().int().min(1).max(12), Key = z.string().min(1).max(600);
const Estimates = z.array(z.object({ key: Key, from_month: Month, amount_inr: Amount })).max(2000);
/** An expense that was not in this year's AOP. */
const Expense = Line.omit({ amount_inr: true, source_key: true }).extend({ id: z.string().uuid() });
/** This year's part of a sheet: party names changed, and expenses added. */
const Year = z.object({
  fy: Base.fy, version: Base.version, names: z.array(z.object({ key: Key, vendor_name: Line.shape.vendor_name })).max(2000),
  added: z.array(Expense.extend({ ytd_inr: Amount, rest_inr: Amount.nullable(), rest_from: Month.nullable() })).max(500),
});
/** A month's figure: of a line that is there (id), or of one the month did not have. */
const Cell = z.union([z.object({ month: Month, id: z.string().uuid(), amount_inr: Amount }), Line.omit({ source_key: true }).extend({ month: Month, key: Key.nullable() })]);
/** Months to freeze or unfreeze, each with its total as it was on screen. */
const Months = { fy: Base.fy, months: z.array(z.object({ month: Month, amount_inr: z.number().finite() })).min(1).max(12), note: Note };
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), ...Base, lines: z.array(Line).max(2000).nullable(), estimates: Estimates, year: Year.nullable() }),
  z.object({
    action: z.literal("months"), department: Dept, fy: Base.fy, versions: z.record(z.string().regex(/^\d{1,2}$/), Base.version),
    cells: z.array(Cell).max(10000), added: z.array(Expense.extend({ months: z.array(z.object({ month: Month, amount_inr: Amount })).min(1).max(12) })).max(500),
  }),
  z.object({ action: z.literal("freeze"), ...Months }),
  z.object({ action: z.literal("unfreeze"), ...Months }),
  z.object({ action: z.literal("submit"), ...Base }),
  z.object({ action: z.enum(["hod_approve", "approve", "return", "reopen"]), ...Base, note: Note }),
]);

/** Every rule (who may act, frozen sheets, stale copies) is enforced in the
 *  database functions; this route only checks the shape of the request. */
export async function POST(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Some lines are incomplete. Check vendor, expense head and cost." }, { status: 400 });
  const b = parsed.data;
  const { data, error } = await (b.action === "save" ? supabase.rpc("fn_dept_sheet_save", {
      p_department: b.department, p_fy: b.fy, p_version: b.version, p_lines: b.lines, p_estimates: b.estimates,
      p_year: b.year?.fy ?? null, p_year_version: b.year?.version ?? null, p_names: b.year?.names ?? null, p_added: b.year?.added ?? null,
    })
    : b.action === "months" ? supabase.rpc("fn_dept_months_save", { p_department: b.department, p_fy: b.fy, p_versions: b.versions, p_cells: b.cells, p_new: b.added })
    : b.action === "freeze" || b.action === "unfreeze" ? supabase.rpc("fn_dept_months_freeze", { p_fy: b.fy, p_months: b.months, p_freeze: b.action === "freeze", p_note: b.note ?? null })
    : b.action === "submit" ? supabase.rpc("fn_dept_cost_submit", { p_department: b.department, p_fy: b.fy, p_version: b.version })
    : supabase.rpc("fn_dept_cost_review", { p_department: b.department, p_fy: b.fy, p_version: b.version, p_action: b.action, p_note: b.note ?? null }));
  if (error) return NextResponse.json({ error: plainError(error) }, { status: 400 });
  // Approval, a freeze and unfreezing change the P&L everywhere it is shown.
  revalidatePath("/", "layout");
  return NextResponse.json({ ok: true, ...(b.action === "save" ? data : b.action === "months" ? { versions: data } : {}) });
}
