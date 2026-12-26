import { NextRequest, NextResponse } from "next/server";
import { readFileSync } from "fs";
import { join } from "path";
import { createClient } from "@/lib/supabase/server";
import { canEnter, carryForward, deptLabel, isDept, monthLabel, sheetKey, toGrid } from "@/lib/dept-costs/model";
import { deptYears, getActor, loadLines, loadVerticals } from "@/lib/dept-costs/server";
import { buildDeptCostWorkbook, type BookRow } from "@/lib/dept-costs/workbook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?sheet=aop|actual|next&dept=hr&fy=FY 2026-27 (fy only for actuals). Row security decides what is in it. */
export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Your session has ended. Please sign in again.", { status: 401 });
  const actor = await getActor(supabase);
  if (!actor) return new NextResponse("You do not have access to this.", { status: 403 });
  const q = req.nextUrl.searchParams, sheet = q.get("sheet"), years = deptYears();
  const year = years.actual.find((y) => y.fy === q.get("fy")) ?? years.actual[0];
  const months = sheet === "actual" ? Array.from({ length: year.open }, (_, i) => i + 1) : [0];
  const fy = sheet === "actual" ? year.fy : sheet === "next" ? years.next : years.current;
  const want = actor.department ?? q.get("dept");
  const dept = isDept(want) ? want : null;
  const own = (l: { department: string }) => !dept || l.department === dept;
  const keys = months.map((m) => sheetKey(fy, m)), aopFy = sheet === "actual" ? year.fy : years.current;
  const [lines, verticals, { data: states }] = await Promise.all([
    loadLines(supabase, actor.orgId, [...new Set([...keys, aopFy])]), loadVerticals(supabase),
    dept ? supabase.from("dept_cost_sheets").select("fiscal_year, status").eq("org_id", actor.orgId).eq("department", dept).in("fiscal_year", keys) : { data: [] as any[] },
  ]);
  const all = lines.filter((l) => own(l) && keys.includes(l.fiscal_year)), aop = lines.filter((l) => own(l) && l.fiscal_year === aopFy);
  // A department that can still enter this gets a file to fill in and upload.
  const open = (k: string) => ["draft", "returned"].includes((states ?? []).find((x: any) => x.fiscal_year === k)?.status ?? "draft");
  const fill = dept && canEnter(actor, dept) && keys.some(open) ? dept : null;
  let rows: BookRow[] = toGrid(all, months);
  if (sheet === "next") {
    const of = (list: typeof lines, d: string) => list.filter((l) => l.department === d);
    rows = [...new Set([...all, ...(fill ? aop : [])].map((l) => l.department))].flatMap((d) => carryForward(of(aop, d), of(all, d), !!fill).map(({ amount_inr, carried: _c, ...r }) => ({ ...r, department: d, amounts: [amount_inr] })));
  } else if (sheet === "actual" && fill) {
    const id = (r: Omit<BookRow, "amounts">) => `${r.vendor_name}|${r.expense_head}|${r.allocation}|${r.business_unit_id}`.toLowerCase(), have = new Set(rows.map(id));
    for (const { amount_inr: _a, source_key: _s, ...l } of aop) if (!have.has(id(l))) { have.add(id(l)); rows.push({ ...l, amounts: months.map(() => null) }); }
  }
  let logo: Buffer | undefined;
  try { logo = readFileSync(join(process.cwd(), "public", "edme-logo.png")); } catch { /* no logo */ }
  const wb = buildDeptCostWorkbook({
    title: `${dept ? deptLabel(dept) : "Department"} Costs · ${fy} ${sheet === "actual" ? "Actual" : "AOP"}`,
    note: fill ? "Enter the cost for each vendor. Names can be amended and new vendors added in the blank lines. Then select Upload Excel." : sheet === "actual" ? "Cost for each month in rupees." : "Full-year cost in rupees.",
    columns: sheet === "actual" ? months.map((m) => monthLabel(fy, m)) : [sheet === "next" ? `${fy} AOP (₹)` : "Cost (₹)"],
    reference: sheet === "next" ? `${years.current} AOP (₹)` : undefined, fill, rows, verticals, logo, perDepartment: !dept,
  });
  return new NextResponse(await wb.xlsx.writeBuffer(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${dept ? deptLabel(dept).replace(/[^A-Za-z]+/g, "-") : "Department"}-Costs-${fy.replace(/\s/g, "-")}-${sheet === "actual" ? "Actual" : "AOP"}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
