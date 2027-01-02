import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { monthLabel, uploadFrom } from "@/lib/dept-costs/model";
import { payrollMember, payrollYears, loadPayroll } from "@/lib/payroll/server";
import { readPayroll } from "@/lib/payroll/read-file";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The payroll Excel, read into the amounts of the page; with actual=yes only its months. The screen shows them for review; saving goes
 *  through /api/payroll. */
export async function POST(req: NextRequest) {
  const supabase = createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });
  const member = await payrollMember(supabase, user.id);
  if (!member) return NextResponse.json({ error: "Payroll is entered by Finance, the CFO and the Owner." }, { status: 403 });
  const form = await req.formData().catch(() => null), file = form?.get("file"), year = String(form?.get("fy") ?? ""), fy = payrollYears().find((y) => y === year);
  if (/^FY 20\d\d-\d\d$/.test(year) && year > payrollYears()[0]) return NextResponse.json({ error: `No month of ${year} has ended yet. ${monthLabel(year, 1)} can be uploaded from ${uploadFrom(year, 1)}.` }, { status: 400 });
  if (!(file instanceof File) || !fy) return NextResponse.json({ error: "Select the Excel file to upload." }, { status: 400 });
  if (file.size > 4_000_000) return NextResponse.json({ error: "The file is larger than 4 MB." }, { status: 400 });
  const read = await readPayroll(await file.arrayBuffer(), await loadPayroll(supabase, member.orgId, fy), form?.get("actual") === "yes");
  return "error" in read ? NextResponse.json({ error: read.error }, { status: 400 }) : NextResponse.json({ ok: true, ...read });
}
