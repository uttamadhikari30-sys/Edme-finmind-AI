import { NextRequest, NextResponse } from "next/server";
import { readFileSync } from "fs";
import { join } from "path";
import { createClient } from "@/lib/supabase/server";
import { ALLOCATED_LABEL, baseDept, canEnter, DEPARTMENTS, deptLabel, isSheet, parseSheet, partLabel, seesMonths, sheetLabel, unitOf, type SheetId } from "@/lib/dept-costs/model";
import { headings, sheetRows } from "@/lib/dept-costs/one-sheet";
import { openSheets } from "@/lib/dept-costs/sheets";
import { getActor, loadDeptCosts } from "@/lib/dept-costs/server";
import { buildDeptCostWorkbook } from "@/lib/dept-costs/workbook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?sheet=hr, one sheet; ?dept=sales, a department with a sheet for each vertical; every department without either.
 *  Row security decides what is in it. */
export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Your session has ended. Please sign in again.", { status: 401 });
  const actor = await getActor(supabase);
  if (!actor) return new NextResponse("You do not have access to this.", { status: 403 });
  const ask = req.nextUrl.searchParams, one = actor.department ?? ask.get("sheet"), want = one ?? ask.get("dept"), dept = isSheet(want) ? want : null;
  if (dept && actor.departments.length && !actor.departments.includes(dept)) return new NextResponse("You do not have access to this.", { status: 403 });
  const data = await loadDeptCosts(supabase, actor.orgId, actor), { lines, verticals, freezes, ledger, sheets, years } = data, book = openSheets(data);
  const team = dept === "sales" && !one, sheet = team ? null : dept;
  // Whoever can still enter next year's AOP on a sheet gets a file to fill in and upload.
  const fill = !!sheet && canEnter(actor, sheet) && ["draft", "returned"].includes(sheets.find((s) => s.department === sheet && s.fiscal_year === years.next)?.status ?? "draft");
  const own: SheetId[] = actor.departments.length ? actor.departments : DEPARTMENTS.map((d) => d.id);
  const list: SheetId[] = sheet ? [sheet] : team ? book.of("sales") : own, split = !!dept || list.every(unitOf); // one tab for each of these sheets, not for a whole department
  const parts = list.map((id) => (split ? { label: partLabel(id, verticals), title: sheetLabel(id, verticals), ids: [id] } : { label: deptLabel(id), ids: book.of(id) }))
    .filter((d) => dept || d.ids.some((id) => { const s = book.sheet(id); return s.year.rows.length || s.plan.length; }));
  let last = 0;
  const departments = parts.map(({ ids, ...d }) => {
    const all = ids.map((id) => book.sheet(id));
    last = Math.max(last, ...all.map((s) => s.year.last));
    return { ...d, year: all.flatMap((s) => s.year.rows), rows: all.flatMap((s) => sheetRows(s.year.rows, s.plan)) };
  });
  // The expenses by month are for Finance, the CFO and the Owner.
  const inYear = (keys: string[]) => keys.map(parseSheet).filter((k) => k.fy === years.current).map((k) => k.month);
  const months = seesMonths(actor) && last ? { fy: years.current, last, frozen: inYear(freezes.map((f) => f.fiscal_year)), closed: inYear(ledger?.closed ?? []) } : undefined;
  const charges = !sheet || (sheet !== "sales" && !unitOf(sheet)) ? undefined : unitOf(sheet) ? [partLabel(sheet, verticals)] : [ALLOCATED_LABEL.common, ALLOCATED_LABEL.mid];
  let logo: Buffer | undefined;
  try { logo = readFileSync(join(process.cwd(), "public", "edme-logo.png")); } catch { /* no logo */ }
  const wb = buildDeptCostWorkbook({ next: years.next, heads: headings(years.current, years.next, last), departments, verticals, charges, by: list.every((id) => baseDept(id) === "sales") ? "Vertical" : "Department", logo, fill, summary: !sheet, months });
  const name = (sheet ? sheetLabel(sheet, verticals) : team ? deptLabel("sales") : "Department wise").replace(/[^A-Za-z0-9]+/g, "-").replace(/-$/, "");
  return new NextResponse(await wb.xlsx.writeBuffer(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${name}-Non-Payroll-Cost-${years.next.replace(/\s/g, "-")}-AOP.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
