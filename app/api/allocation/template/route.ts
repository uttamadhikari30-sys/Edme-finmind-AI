import { readFileSync } from "fs";
import { join } from "path";
import { NextRequest, NextResponse } from "next/server";
import { requireMember } from "@/lib/sales/data-cuts-access";
import { ALLOCATION_EDITORS, fyOf, loadAllocation } from "@/lib/allocation/server";
import { ALL_COLUMNS, columnsFor } from "@/lib/allocation/model";
import { buildVolumesWorkbook } from "@/lib/allocation/workbook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?purpose=mis|aop: the volumes the saved pools of that rule book need; with &all=1 those of every driver. */
export async function GET(req: NextRequest) {
  const m = await requireMember(ALLOCATION_EDITORS);
  if (m.fail) return m.fail;
  const purpose = req.nextUrl.searchParams.get("purpose") === "aop" ? "aop" : "mis";
  const { pools, volumes, units } = await loadAllocation(m.supabase, m.orgId);
  let logo: Buffer | undefined;
  try { logo = readFileSync(join(process.cwd(), "public", "edme-logo.png")); } catch { /* template without the logo */ }
  const fy = fyOf(purpose);
  const wb = buildVolumesWorkbook({ fy, units, columns: req.nextUrl.searchParams.has("all") ? ALL_COLUMNS : columnsFor(pools.filter((p) => p.purpose === purpose)), volumes, logo });
  return new NextResponse((await wb.xlsx.writeBuffer()) as any, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Allocation-Volumes-${fy.replace(" ", "-")}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
