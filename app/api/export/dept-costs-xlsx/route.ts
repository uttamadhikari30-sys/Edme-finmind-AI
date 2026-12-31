import { NextRequest, NextResponse } from "next/server";
import { readFileSync } from "fs";
import { join } from "path";
import { createClient } from "@/lib/supabase/server";
import { canEnter, DEPARTMENTS, deptLabel, isDept, parseSheet, seesMonths } from "@/lib/dept-costs/model";
import { headings, sheetRows, thisYear } from "@/lib/dept-costs/one-sheet";
import { getActor, loadDeptCosts } from "@/lib/dept-costs/server";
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
  const want = actor.department ?? req.nextUrl.searchParams.get("dept"), dept = isDept(want) ? want : null;
  const { lines, verticals, estimates, names, added, freezes, ledger, sheets, years } = await loadDeptCosts(supabase, actor.orgId, actor), over = years.actual.find((y) => y.fy === years.current)?.over ?? 0;
  // A department that can still enter next year's AOP gets a file to fill in and upload.
  const fill = !!dept && canEnter(actor, dept) && ["draft", "returned"].includes(sheets.find((s) => s.department === dept && s.fiscal_year === years.next)?.status ?? "draft");
  let last = 0;
  const departments = DEPARTMENTS.filter((d) => (dept ? d.id === dept : lines.some((l) => l.department === d.id))).map((d) => {
    const own = lines.filter((l) => l.department === d.id), mine = (x: { department: string; fiscal_year: string }) => x.department === d.id && x.fiscal_year === years.current, month = (k: string) => { const s = parseSheet(k); return s.fy === years.current && s.month > 0; };
    const year = thisYear(own.filter((l) => l.fiscal_year === years.current), own.filter((l) => month(l.fiscal_year)), over, estimates.filter((e) => e.department === d.id), { names: names.filter(mine), added: added.filter(mine) });
    last = Math.max(last, year.last);
    return { department: d.id, year: year.rows, rows: sheetRows(year.rows, own.filter((l) => l.fiscal_year === years.next)) };
  });
  // The expenses by month are for Finance, the CFO and the Owner.
  const inYear = (keys: string[]) => keys.map(parseSheet).filter((k) => k.fy === years.current).map((k) => k.month);
  const months = seesMonths(actor) && last ? { fy: years.current, last, frozen: inYear(freezes.map((f) => f.fiscal_year)), closed: inYear(ledger?.closed ?? []) } : undefined;
  let logo: Buffer | undefined;
  try { logo = readFileSync(join(process.cwd(), "public", "edme-logo.png")); } catch { /* no logo */ }
  const wb = buildDeptCostWorkbook({ next: years.next, heads: headings(years.current, years.next, last), departments, verticals, logo, fill, summary: !dept, months });
  return new NextResponse(await wb.xlsx.writeBuffer(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${dept ? deptLabel(dept).replace(/[^A-Za-z]+/g, "-") : "Department-wise"}-Non-Payroll-Cost-${years.next.replace(/\s/g, "-")}-AOP.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
