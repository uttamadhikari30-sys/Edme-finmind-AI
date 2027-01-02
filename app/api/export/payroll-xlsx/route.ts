import { NextRequest, NextResponse } from "next/server";
import { readFileSync } from "fs";
import { join } from "path";
import { createClient } from "@/lib/supabase/server";
import { actualYears, baseYear, bookYears } from "@/lib/dept-costs/model";
import { istDate } from "@/lib/dept-costs/timeline";
import { loadPayroll, payrollMember, payrollYears } from "@/lib/payroll/server";
import { buildPayrollTemplate, buildPayrollWorkbook } from "@/lib/payroll/workbook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?year=2026: the payroll of a year by vertical, to fill in and upload again. ?year=2027&actual=1: only its actual, month by month. */
export async function GET(req: NextRequest) {
  const supabase = createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Your session has ended. Please sign in again.", { status: 401 });
  const member = await payrollMember(supabase, user.id);
  if (!member) return new NextResponse("You do not have access to this.", { status: 403 });
  const ask = req.nextUrl.searchParams, today = istDate(), of = ask.has("actual") ? bookYears(today).actual.find((y) => y.slice(3, 7) === ask.get("year")) ?? actualYears(today)[0].fy : null;
  const data = await loadPayroll(supabase, member.orgId, of ? baseYear(today, "actual", of) : payrollYears(ask.get("year"))[0]);
  let logo: Buffer | undefined;
  try { logo = readFileSync(join(process.cwd(), "public", "edme-logo.png")); } catch { /* no logo */ }
  return new NextResponse(await (of ? buildPayrollTemplate(data, of, logo) : buildPayrollWorkbook(data, logo)).xlsx.writeBuffer(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Payroll-${of ? "Actual" : "Cost"}-${(of ?? data.fy).replace(/\s/g, "-")}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
