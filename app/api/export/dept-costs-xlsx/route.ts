import { NextRequest, NextResponse } from "next/server";
import { readFileSync } from "fs";
import { join } from "path";
import { createClient } from "@/lib/supabase/server";
import { deptLabel, fyFor, isDept } from "@/lib/dept-costs/model";
import { getActor, loadLines, loadVerticals } from "@/lib/dept-costs/server";
import { buildDeptCostWorkbook } from "@/lib/dept-costs/workbook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?year=last|current|next&dept=hr — last year's file doubles as the upload template. */
export async function GET(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Not signed in.", { status: 401 });
  const actor = await getActor(supabase);
  if (!actor) return new NextResponse("You do not have access to this.", { status: 403 });
  const year = req.nextUrl.searchParams.get("year");
  const fy = fyFor(year === "last" ? -1 : year === "next" ? 1 : 0);
  const want = actor.department ?? req.nextUrl.searchParams.get("dept");
  const dept = isDept(want) ? want : null;
  const [all, verticals] = await Promise.all([loadLines(supabase, actor.orgId, [fy]), loadVerticals(supabase)]);
  let logo: Buffer | undefined;
  try { logo = readFileSync(join(process.cwd(), "public", "edme-logo.png")); } catch { /* no logo */ }
  const wb = buildDeptCostWorkbook({
    title: `${dept ? deptLabel(dept) : "Department"} Costs${year === "last" ? " — Last Year Expenses" : year === "next" ? " — AOP" : ""}`,
    fy, verticals, logo, lines: dept ? all.filter((l) => l.department === dept) : all, blankRows: year === "last" ? 200 : 0,
  });
  return new NextResponse(await wb.xlsx.writeBuffer(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${dept ? deptLabel(dept).replace(/[^A-Za-z]+/g, "-") : "Department"}-Costs-${fy.replace(/\s/g, "-")}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
