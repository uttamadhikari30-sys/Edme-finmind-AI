import { NextRequest, NextResponse } from "next/server";
import { readFileSync } from "fs";
import { join } from "path";
import { createClient } from "@/lib/supabase/server";
import { loadPayroll, payrollMember, payrollYears } from "@/lib/payroll/server";
import { buildPayrollWorkbook } from "@/lib/payroll/workbook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?year=2026: the payroll of a year by vertical, to fill in and upload again. */
export async function GET(req: NextRequest) {
  const supabase = createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Your session has ended. Please sign in again.", { status: 401 });
  const member = await payrollMember(supabase, user.id);
  if (!member) return new NextResponse("You do not have access to this.", { status: 403 });
  const data = await loadPayroll(supabase, member.orgId, payrollYears(req.nextUrl.searchParams.get("year"))[0]);
  let logo: Buffer | undefined;
  try { logo = readFileSync(join(process.cwd(), "public", "edme-logo.png")); } catch { /* no logo */ }
  return new NextResponse(await buildPayrollWorkbook(data, logo).xlsx.writeBuffer(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Payroll-Cost-${data.fy.replace(/\s/g, "-")}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
