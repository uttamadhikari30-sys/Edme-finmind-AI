import { readFileSync } from "fs";
import { join } from "path";
import { NextResponse } from "next/server";
import { requireMember } from "@/lib/sales/data-cuts-access";
import { loadDataCuts } from "@/lib/sales/data-cuts-loader";
import { SETUP_EDITORS } from "@/lib/sales/data-cuts-setup";
import { buildSetupTemplate } from "@/lib/sales/data-cuts-workbook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const m = await requireMember(SETUP_EDITORS);
  if (m.fail) return m.fail;
  let logo: Buffer | undefined;
  try { logo = readFileSync(join(process.cwd(), "public", "edme-logo.png")); } catch { /* template without the logo */ }
  const buf = await buildSetupTemplate(await loadDataCuts(m.supabase, m.orgId), logo).xlsx.writeBuffer();
  return new NextResponse(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="Sales-Head-Setup.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}
