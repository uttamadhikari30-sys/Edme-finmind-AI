import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { readFileSync } from "fs";
import { join } from "path";
import { createClient } from "@/lib/supabase/server";
import { COST_CATS, COST_HEADS, BUCKET_LABEL } from "@/lib/pl/cost-control";
import { loadCostConfig, headAmounts } from "@/lib/pl/cost-config";
import { istDate } from "@/lib/dept-costs/timeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CR = 1e7;
const NAVY = "FF0B1B33";
const GREEN = "FF1F7A4D";

/**
 * GET /api/export/cost-config-template
 * The round-trip Cost Control template: one row per expense head with the
 * current MIS Actual & AOP Plan company ₹ Cr. Edit the two amount columns and
 * upload it back at /api/cost-config/upload — matched by the hidden Code column.
 */
export async function GET(_req: NextRequest) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });

  const { data: member } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle()) as { data: { org_id: string; role: string } | null };
  if (!member) return new NextResponse("No org", { status: 403 });
  if ((member.role || "").toLowerCase() === "bh") return new NextResponse("Forbidden", { status: 403 });
  const cfg = await loadCostConfig(supabase, member.org_id);

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Cost Heads", { views: [{ state: "frozen", ySplit: 3, showGridLines: false }] });
  ws.columns = [
    { key: "cat", width: 16 },
    { key: "head", width: 34 },
    { key: "code", width: 16 },
    { key: "alloc", width: 20 },
    { key: "mis", width: 16 },
    { key: "aop", width: 16 },
  ];

  try {
    const logo = readFileSync(join(process.cwd(), "public", "edme-logo.png"));
    const id = wb.addImage({ buffer: logo as any, extension: "png" });
    ws.addImage(id, { tl: { col: 0.15, row: 0.15 }, ext: { width: 150, height: 36 } });
  } catch {
    /* no logo */
  }

  ws.mergeCells("B1:F1");
  const title = ws.getCell("B1");
  title.value = "FINMIND AI · Cost Control Template — edit MIS Actual / AOP Plan (₹ Cr), then upload";
  title.font = { bold: true, size: 12, color: { argb: NAVY } };
  title.alignment = { vertical: "middle" };
  ws.getRow(1).height = 30;

  const header = ws.getRow(2);
  header.values = ["CATEGORY", "HEAD", "CODE", "ALLOCATION", "MIS ACTUAL (₹ Cr)", "AOP PLAN (₹ Cr)"];
  header.eachCell((c) => {
    c.font = { bold: true, size: 10, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: GREEN } };
    c.alignment = { vertical: "middle", horizontal: "center" };
  });
  header.height = 20;

  const actual = headAmounts("actual", cfg), plan = headAmounts("plan", cfg);
  const catLabel: Record<string, string> = Object.fromEntries(COST_CATS.map((c) => [c.key, c.label]));
  let r = 3;
  for (const cat of COST_CATS) {
    for (const h of COST_HEADS.filter((x) => x.cat === cat.key)) {
      const row = ws.getRow(r);
      row.getCell(1).value = catLabel[h.cat];
      row.getCell(2).value = h.label;
      row.getCell(3).value = h.code;
      row.getCell(4).value = BUCKET_LABEL[h.bucket];
      row.getCell(5).value = +(actual[h.code] / CR).toFixed(2);
      row.getCell(6).value = +(plan[h.code] / CR).toFixed(2);
      row.getCell(5).numFmt = '#,##0.00';
      row.getCell(6).numFmt = '#,##0.00';
      // Amount columns are the editable ones — tint them
      [5, 6].forEach((ci) => {
        row.getCell(ci).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFF6F1" } };
      });
      row.getCell(3).font = { color: { argb: "FF9AA7B4" }, size: 9 };
      r++;
    }
  }

  const buf = await wb.xlsx.writeBuffer();
  const stamp = istDate();
  return new NextResponse(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Cost-Control-Template-${stamp}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
