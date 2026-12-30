import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import ExcelJS from "exceljs";
import { logAudit } from "@/lib/audit";
import { requireMember } from "@/lib/sales/data-cuts-access";
import { applySetup, SETUP_EDITORS, type SetupRow } from "@/lib/sales/data-cuts-setup";
import { SETUP_HEADERS } from "@/lib/sales/data-cuts-workbook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const plain = (v: any): any => (v && typeof v === "object" ? ("result" in v ? v.result : "richText" in v ? v.richText.map((t: any) => t.text).join("") : v.text ?? null) : v);
const text = (v: any) => String(plain(v) ?? "").trim();

export async function POST(req: NextRequest) {
  const m = await requireMember(SETUP_EDITORS);
  if (m.fail) return m.fail;
  const bad = (error: string) => NextResponse.json({ error }, { status: 400 });
  const file = (await req.formData().catch(() => null))?.get("file");
  if (!(file instanceof File)) return bad("Select the setup Excel file to upload.");
  if (file.size > 2_000_000) return bad("That file is too large for the setup template.");
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load((await file.arrayBuffer()) as any); } catch { return bad("This file could not be read as Excel (.xlsx)."); }
  const ws = wb.getWorksheet("Sales Head Setup") ?? wb.worksheets[0];
  if (!ws) return bad("The workbook has no sheets.");

  let header = 0;
  ws.eachRow((row, n) => { if (!header && text(row.getCell(1).value).toUpperCase() === "CODE") header = n; });
  if (!header || SETUP_HEADERS.some((h, i) => text(ws.getCell(header, i + 1).value) !== h)) return bad("Column headings do not match. Download a fresh template and copy your figures in.");

  const { data: units, error: unitError } = await m.supabase.from("reporting_units").select("code, name").eq("org_id", m.orgId);
  if (unitError) return NextResponse.json({ error: "The list of teams could not be read. Please try again." }, { status: 500 });
  const unitCode = new Map(((units as any[]) ?? []).map((u) => [String(u.name).toLowerCase(), u.code as string]));
  const rows: SetupRow[] = [];
  for (let n = header + 1; n <= ws.rowCount; n++) {
    const code = text(ws.getCell(n, 1).value);
    if (!code) continue;
    const team = text(ws.getCell(n, 3).value);
    if (team && !unitCode.has(team.toLowerCase())) return bad(`Row ${n}: team "${team}" is not one of the listed teams.`);
    const nums: (number | null)[] = [];
    for (let c = 4; c <= 9; c++) {
      const raw = text(ws.getCell(n, c).value).replace(/,/g, "");
      if (raw === "") { nums.push(null); continue; }
      if (!Number.isFinite(Number(raw))) return bad(`Row ${n}: "${raw}" under ${SETUP_HEADERS[c - 1]} is not a number.`);
      nums.push(Number(raw));
    }
    rows.push({
      code, unit: team ? unitCode.get(team.toLowerCase())! : null,
      mis: { rm: nums[0], ctc: nums[1], reward: nums[2] }, aop: { rm: nums[3], ctc: nums[4], reward: nums[5] },
      confirmed: text(ws.getCell(n, 10).value).toLowerCase() === "confirmed",
    });
  }
  if (!rows.length) return bad("No sales heads were found under the headings.");
  const res = await applySetup(m.supabase, m.orgId, m.user.id, rows);
  if (res.teams || res.inputs) {
    await logAudit(m.supabase, { orgId: m.orgId, user: m.user, role: m.role, action: "data_cuts.upload", entity: "productivity_inputs", summary: `Excel upload: ${res.teams} team assignments, ${res.inputs} RM/CTC/reward records` });
    ["/data-cuts", "/sales-team-mis", "/sales-team-aop"].forEach((p) => revalidatePath(p));
  }
  return NextResponse.json(res, { status: res.error ? 400 : 200 });
}
