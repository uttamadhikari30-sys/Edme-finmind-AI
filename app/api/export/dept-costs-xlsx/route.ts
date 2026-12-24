import { NextRequest, NextResponse } from "next/server";
import { readFileSync } from "fs";
import { join } from "path";
import { createClient } from "@/lib/supabase/server";
import { deptLabel, isDept, monthLabel, sheetKey, toGrid } from "@/lib/dept-costs/model";
import { deptYears, getActor, loadLines, loadVerticals } from "@/lib/dept-costs/server";
import { buildDeptCostWorkbook } from "@/lib/dept-costs/workbook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?sheet=aop|actual|next&dept=hr&fy=FY 2026-27 (fy only for actuals). Row security decides what is in it. */
export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Not signed in.", { status: 401 });
  const actor = await getActor(supabase);
  if (!actor) return new NextResponse("You do not have access to this.", { status: 403 });
  const q = req.nextUrl.searchParams, sheet = q.get("sheet"), years = deptYears();
  const year = years.actual.find((y) => y.fy === q.get("fy")) ?? years.actual[0];
  const months = sheet === "actual" ? Array.from({ length: year.open }, (_, i) => i + 1) : [0];
  const fy = sheet === "actual" ? year.fy : sheet === "next" ? years.next : years.current;
  const want = actor.department ?? q.get("dept");
  const dept = isDept(want) ? want : null;
  const [all, verticals] = await Promise.all([loadLines(supabase, actor.orgId, months.map((m) => sheetKey(fy, m))), loadVerticals(supabase)]);
  let logo: Buffer | undefined;
  try { logo = readFileSync(join(process.cwd(), "public", "edme-logo.png")); } catch { /* no logo */ }
  const wb = buildDeptCostWorkbook({
    title: `${dept ? deptLabel(dept) : "Department"} Costs · ${fy} ${sheet === "actual" ? "Actual" : "AOP"}`,
    note: sheet === "actual" ? "Cost for each month in rupees." : "Full-year cost in rupees.",
    columns: sheet === "actual" ? months.map((m) => monthLabel(fy, m)) : ["Cost (₹)"],
    rows: toGrid(dept ? all.filter((l) => l.department === dept) : all, months), verticals, logo,
  });
  return new NextResponse(await wb.xlsx.writeBuffer(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${dept ? deptLabel(dept).replace(/[^A-Za-z]+/g, "-") : "Department"}-Costs-${fy.replace(/\s/g, "-")}-${sheet === "actual" ? "Actual" : "AOP"}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
