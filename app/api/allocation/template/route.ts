import { readFileSync } from "fs";
import { join } from "path";
import { NextRequest, NextResponse } from "next/server";
import { requireMember } from "@/lib/sales/data-cuts-access";
import { ALLOCATION_EDITORS, fyOf, loadAllocation } from "@/lib/allocation/server";
import { ALL_COLUMNS, columnsFor, isDriver, lastVolumes, slice, wayFrom } from "@/lib/allocation/model";
import { buildVolumesWorkbook } from "@/lib/allocation/workbook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET ?purpose=mis|aop: the volumes the saved rules of that book need, or those of &drivers=rfq,headcount; with &all=1, or where none is needed, those of every driver. */
export async function GET(req: NextRequest) {
  const m = await requireMember(ALLOCATION_EDITORS);
  if (m.fail) return m.fail;
  const purpose = req.nextUrl.searchParams.get("purpose") === "aop" ? "aop" : "mis";
  const { pools, volumes, units } = await loadAllocation(m.supabase, m.orgId);
  let logo: Buffer | undefined;
  try { logo = readFileSync(join(process.cwd(), "public", "edme-logo.png")); } catch { /* template without the logo */ }
  const fy = fyOf(purpose), asked = (req.nextUrl.searchParams.get("drivers") ?? "").split(",").filter(isDriver);
  const needed = req.nextUrl.searchParams.has("all") ? [] : columnsFor([asked.length ? asked.map((x) => slice(x)) : wayFrom(pools.filter((p) => p.purpose === purpose))]);
  const wb = buildVolumesWorkbook({ fy, units, columns: needed.length ? needed : ALL_COLUMNS, volumes, last: purpose === "aop" ? lastVolumes(volumes, fy) : undefined, logo });
  return new NextResponse((await wb.xlsx.writeBuffer()) as any, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Allocation-Volumes-${fy.replace(" ", "-")}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
