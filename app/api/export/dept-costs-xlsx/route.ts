import { NextRequest, NextResponse } from "next/server";
import { readFileSync } from "fs";
import { join } from "path";
import { createClient } from "@/lib/supabase/server";
import { canEnter, DEPARTMENTS, deptLabel, isDept, sheetKey } from "@/lib/dept-costs/model";
import { headings, sheetRows, thisYear } from "@/lib/dept-costs/one-sheet";
import { deptYears, getActor, loadEstimates, loadLines, loadVerticals } from "@/lib/dept-costs/server";
import { buildDeptCostWorkbook } from "@/lib/dept-costs/workbook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?dept=hr, or every department without it. Row security decides what is in it. */
export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Your session has ended. Please sign in again.", { status: 401 });
  const actor = await getActor(supabase);
  if (!actor) return new NextResponse("You do not have access to this.", { status: 403 });
  const years = deptYears(), over = years.actual.find((y) => y.fy === years.current)?.over ?? 0;
  const want = actor.department ?? req.nextUrl.searchParams.get("dept"), dept = isDept(want) ? want : null;
  const months = Array.from({ length: over }, (_, i) => sheetKey(years.current, i + 1));
  const [lines, verticals, estimates, { data: state }] = await Promise.all([
    loadLines(supabase, actor.orgId, [years.current, years.next, ...months]), loadVerticals(supabase), loadEstimates(supabase, actor.orgId, years.next),
    dept ? supabase.from("dept_cost_sheets").select("status").eq("org_id", actor.orgId).eq("department", dept).eq("fiscal_year", years.next).maybeSingle() : { data: null as any },
  ]);
  // A department that can still enter next year's AOP gets a file to fill in and upload.
  const fill = !!dept && canEnter(actor, dept) && ["draft", "returned"].includes((state as any)?.status ?? "draft");
  let last = 0;
  const departments = DEPARTMENTS.filter((d) => (dept ? d.id === dept : lines.some((l) => l.department === d.id))).map((d) => {
    const own = lines.filter((l) => l.department === d.id), year = thisYear(own.filter((l) => l.fiscal_year === years.current), own.filter((l) => months.includes(l.fiscal_year)), over, estimates.filter((e) => e.department === d.id));
    last = Math.max(last, year.last);
    return { department: d.id, rows: sheetRows(year.rows, own.filter((l) => l.fiscal_year === years.next)) };
  });
  let logo: Buffer | undefined;
  try { logo = readFileSync(join(process.cwd(), "public", "edme-logo.png")); } catch { /* no logo */ }
  const wb = buildDeptCostWorkbook({ next: years.next, heads: headings(years.current, years.next, last), departments, verticals, logo, fill, summary: !dept });
  return new NextResponse(await wb.xlsx.writeBuffer(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${dept ? deptLabel(dept).replace(/[^A-Za-z]+/g, "-") : "Department-wise"}-Non-Payroll-Cost-${years.next.replace(/\s/g, "-")}-AOP.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
