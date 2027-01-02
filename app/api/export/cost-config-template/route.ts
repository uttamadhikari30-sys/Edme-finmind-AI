import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { readFile } from "fs/promises";
import { join } from "path";
import { createClient } from "@/lib/supabase/server";
import { CATEGORY_LABEL } from "@/lib/allocation/model";
import { COST_HEADS, headName } from "@/lib/pl/cost-control";
import { loadCostConfig, headAmounts } from "@/lib/pl/cost-config";
import { planYears } from "@/lib/pl/head-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CR = 1e7, HEAD = 4, NAVY = "FF1C3687", INK = "FF3A4A63", GREY = "FF7888AA";
const fill = (argb: string) => ({ type: "pattern" as const, pattern: "solid" as const, fgColor: { argb } }), hair = { bottom: { style: "hair" as const, color: { argb: "FFD5DCEB" } } };

/** GET /api/export/cost-config-template: the Mid Office and Support heads of the AOP with their company ₹ Cr, to change
 *  and upload back at /api/cost-config/upload, which finds a head by its code. */
export async function GET() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  const { data: member } = (await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle()) as { data: { org_id: string; role: string } | null };
  if (!member) return new NextResponse("No org", { status: 403 });
  if ((member.role || "").toLowerCase() === "bh") return new NextResponse("Forbidden", { status: 403 });

  const [cost, logo] = await Promise.all([loadCostConfig(supabase, member.org_id), readFile(join(process.cwd(), "public", "edme-logo.png")).catch(() => null)]);
  const { fy } = planYears(cost), now = headAmounts("plan", cost), wb = new ExcelJS.Workbook();
  wb.creator = "FINMIND AI";
  const ws = wb.addWorksheet("Expense Heads", { views: [{ showGridLines: false, state: "frozen", ySplit: HEAD }], pageSetup: { paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 } });
  [20, 40, 16, 24].forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  if (logo) ws.addImage(wb.addImage({ buffer: logo as any, extension: "png" }), { tl: { col: 0.1, row: 0.2 } as any, ext: { width: 130, height: 31 }, editAs: "oneCell" });
  ws.getRow(1).height = 32;
  Object.assign(ws.getCell("B1"), { value: `Expense Heads, AOP ${fy}`, font: { bold: true, size: 14, color: { argb: NAVY } }, alignment: { vertical: "middle" } });
  Object.assign(ws.getCell("B2"), { value: "Company amounts for the whole year in ₹ Cr. A head left blank keeps its amount.", font: { size: 10, color: { argb: GREY } } });
  ws.getRow(HEAD).height = 26;
  ["OFFICE", "EXPENSE HEAD", "CODE", `AOP ${fy} (₹ Cr)`].forEach((h, i) => Object.assign(ws.getCell(HEAD, i + 1), { value: h, font: { bold: true, size: 11, color: { argb: "FFFFFFFF" } }, fill: fill(NAVY), alignment: { vertical: "middle", horizontal: i === 3 ? "right" : "left" } }));
  COST_HEADS.filter((h) => h.bucket !== "direct").forEach((h, r) => {
    const cells = [CATEGORY_LABEL[h.bucket as "mid" | "support"], headName(h.code), h.code, +((now[h.code] ?? 0) / CR).toFixed(2)];
    cells.forEach((value, i) => Object.assign(ws.getCell(HEAD + 1 + r, i + 1), { value, border: hair, font: { size: i === 2 ? 9 : 11, color: { argb: i === 2 ? GREY : INK } } }));
    Object.assign(ws.getCell(HEAD + 1 + r, 4), { numFmt: "#,##0.00", fill: fill("FFF4F6FC"), dataValidation: { type: "decimal", operator: "greaterThanOrEqual", formulae: [0], allowBlank: true, showErrorMessage: true, error: "Enter an amount in ₹ Cr, zero or more." } });
  });

  return new NextResponse(await wb.xlsx.writeBuffer(), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Expense-Heads-${fy.replace(" ", "-")}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
