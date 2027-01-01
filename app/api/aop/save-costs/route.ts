import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { hiringCost } from "@/lib/aop/cost-line";
import { IN_REVIEW } from "@/lib/aop/status";
import { logAudit } from "@/lib/audit";
import { ownVertical } from "@/lib/own-vertical";
import { replaceRows } from "@/lib/replace-rows";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const KINDS = ["hiring", "direct"];
const no = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** POST { fiscal_year, business_unit_id?, lines: [{ category, label, headcount, ctc_fixed, ctc_variable, start_month, amount }] }:
 *  a Business Head saves the vertical's own cost, in place of the lines saved before: new hiring (head count × CTC, from
 *  the joining month) and direct cost. Mid office and support cost is entered by Finance. */
export async function POST(req: NextRequest) {
  const supabase = createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) return no("Your session has ended. Please sign in again.", 401);
  const { data: member } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (!member) return no("Your account is not linked to an organisation.", 403);
  const orgId = (member as any).org_id as string, role = ((member as any).role as string)?.toLowerCase();

  const body = (await req.json().catch(() => ({}))) as { fiscal_year?: string; business_unit_id?: string; lines?: any[] };
  const fy = body.fiscal_year?.trim();
  if (!fy || !/^FY \d{4}-\d{2}$/.test(fy) || !Array.isArray(body.lines)) return no("The cost plan could not be read. Please refresh the page and try again.");
  if (body.lines.length > 500) return no("A cost plan can hold up to 500 lines.");

  let unit = body.business_unit_id ?? null;
  if (role === "bh") {
    unit = (await ownVertical(supabase, orgId, user.id))?.id ?? null;
    if (!unit) return no("No vertical has been assigned to you.", 403);
  } else if (role !== "owner") return no("You have view-only access to this vertical's plan.", 403);
  if (!unit) return no("Choose a vertical.");

  const [sub, ver] = await Promise.all([
    supabase.from("aop_submissions").select("status").eq("org_id", orgId).eq("business_unit_id", unit).eq("fiscal_year", fy).maybeSingle(),
    supabase.from("aop_versions").select("status").eq("org_id", orgId).eq("fiscal_year", fy).maybeSingle(),
  ]);
  if (sub.error || ver.error) return no("The cost plan could not be saved. Please try again.", 500);
  if (IN_REVIEW.includes((sub.data as any)?.status)) return no("This plan is in review or approved, so it is locked. It opens again when it is returned for revision.", 409);
  if (["frozen", "approved"].includes((ver.data as any)?.status)) return no(`The ${fy} AOP is locked.`, 409);

  // Check every line before anything is written.
  const rows: { category: string; label: string; headcount: number; ctc_fixed: number; ctc_variable: number; ctc_annual: number; start_month: number; amount: number }[] = [];
  for (const l of body.lines) {
    if (!l || !KINDS.includes(l.category)) return no("The cost plan could not be read. Please refresh the page and try again.");
    const hiring = l.category === "hiring", label = String(l.label ?? "").trim().slice(0, 200), who = label || (hiring ? "a hiring line" : "a direct cost");
    const v = [l.headcount, l.ctc_fixed, l.ctc_variable, l.amount].map((x) => Math.round(Number(x ?? 0) * 100) / 100), [heads, typed, variable, given] = v;
    if (v.some((x) => !(x >= 0 && x <= 1e12))) return no(`Check the amounts of ${who}. Each must be between ₹0 and ₹1,00,000 Cr.`);
    if (hiring && (!Number.isInteger(heads) || heads > 1e5)) return no(`Enter the head count of ${who} as a whole number.`);
    const start = hiring ? Number(l.start_month ?? 1) : 1;
    if (!Number.isInteger(start) || start < 1 || start > 12) return no(`Choose the joining month of ${who}.`);
    const fixed = typed || variable ? typed : Number(l.ctc_annual) || 0, ctc = hiring ? fixed + variable : 0, amount = hiring ? hiringCost(heads, ctc, start) : given; // older lines hold only the total CTC
    if (amount > 1e12) return no(`Check the amounts of ${who}. The cost must be below ₹1,00,000 Cr.`);
    if (!label && amount) return no(hiring ? "Enter a role for each hiring line." : "Enter a cost head for each direct cost.");
    if (label) rows.push({ category: l.category, label, headcount: hiring ? heads : 0, ctc_fixed: hiring ? fixed : 0, ctc_variable: hiring ? variable : 0, ctc_annual: ctc, start_month: start, amount });
  }

  const failed = await replaceRows(supabase, "aop_cost_lines", (q) => q.eq("org_id", orgId).eq("business_unit_id", unit).eq("fiscal_year", fy).in("category", KINDS),
    rows.map((r) => ({ org_id: orgId, fiscal_year: fy, business_unit_id: unit, entered_by: "bh", ...r })));
  if (failed) { console.error("aop.save_costs", failed); return no("The cost plan was not saved. The one saved before is unchanged. Please try again.", 500); }

  const total = rows.reduce((t, r) => t + r.amount, 0);
  await logAudit(supabase, { orgId, user, role, action: "aop.save_costs", entity: "aop_cost_lines", summary: `Saved vertical cost plan (${rows.length} lines) for ${fy}`, metadata: { fiscal_year: fy, business_unit_id: unit, lines: rows.length, total_cost: total } });
  return NextResponse.json({ ok: true, lines: rows.length, total_cost: total });
}
