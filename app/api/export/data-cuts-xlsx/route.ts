import { readFileSync } from "fs";
import { join } from "path";
import { NextRequest, NextResponse } from "next/server";
import { DATA_CUT_VIEWERS, requireMember } from "@/lib/sales/data-cuts-access";
import { loadDataCuts } from "@/lib/sales/data-cuts-loader";
import { buildDataCutsWorkbook } from "@/lib/sales/data-cuts-workbook";
import type { CutDim, Filters } from "@/lib/sales/data-cuts";
import { istDate } from "@/lib/dept-costs/timeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const m = await requireMember(DATA_CUT_VIEWERS);
  if (m.fail) return m.fail;
  const dc = await loadDataCuts(m.supabase, m.orgId);
  const q = req.nextUrl.searchParams;
  const filters: Filters = {};
  (["basis", "lob", "state", "branch"] as CutDim[]).forEach((d) => {
    const i = Number(q.get(d) ?? NaN);
    if (Number.isInteger(i) && i >= 0 && i < dc.dims[d].length) filters[d] = i;
  });
  let logo: Buffer | undefined;
  try { logo = readFileSync(join(process.cwd(), "public", "edme-logo.png")); } catch { /* export without the logo */ }
  const buf = await buildDataCutsWorkbook(dc, { scopeId: q.get("scope") ?? "all", filters, logo }).xlsx.writeBuffer();
  return new NextResponse(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="MIS-AOP-Data-Cuts-${istDate()}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
