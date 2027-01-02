import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import ExcelJS from "exceljs";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";
import { headAmounts, loadCostConfig, rupeesToPct } from "@/lib/pl/cost-config";
import { COST_HEADS } from "@/lib/pl/cost-control";
import { planYears } from "@/lib/pl/head-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CR = 1e7;
const VALID = new Set(COST_HEADS.filter((h) => h.bucket !== "direct").map((h) => h.code));

const norm = (v: any) => String(v ?? "").trim().toLowerCase();
const num = (v: any) => {
  if (v && typeof v === "object" && "result" in v) v = (v as any).result;
  const n = Number(String(v ?? "").replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) ? n : null;
};

/**
 * POST /api/cost-config/upload  (multipart: file=<xlsx>)
 * Reads the Expense Heads template: the Mid Office and Support heads of the AOP, company ₹ Cr
 * amounts that are stored as % of its revenue. Matched by the CODE column. The actual amounts and the
 * Front Office rows of an earlier template are left out.
 */
export async function POST(req: NextRequest) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });

  const { data: member } = await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();
  if (!member) return NextResponse.json({ error: "Your account is not linked to an organisation." }, { status: 403 });
  const orgId = (member as any).org_id as string;
  const role = ((member as any).role as string).toLowerCase();
  if (!["owner", "cfo", "finance"].includes(role)) {
    return NextResponse.json({ error: "Only Finance, the CFO or the Owner can upload expense heads." }, { status: 403 });
  }

  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Select the Excel file to upload." }, { status: 400 });

  const wb = new ExcelJS.Workbook();
  try {
    await wb.xlsx.load((await file.arrayBuffer()) as any);
  } catch {
    return NextResponse.json({ error: "The Excel file could not be read." }, { status: 400 });
  }
  const ws = wb.worksheets[0];
  if (!ws) return NextResponse.json({ error: "The workbook has no worksheet." }, { status: 400 });

  // Locate the header row and the columns we need.
  let headerRow = -1;
  let cCode = -1, cAop = -1, fileYear = "";
  ws.eachRow((row, rn) => {
    if (headerRow > 0) return;
    const cells = (row.values as any[]) ?? [];
    const idxOf = (pred: (s: string) => boolean) => cells.findIndex((v) => pred(norm(v)));
    const code = idxOf((s) => s === "code");
    if (code > 0) {
      headerRow = rn;
      cCode = code;
      cAop = idxOf((s) => s.includes("aop") || s.includes("plan"));
      fileYear = String(cells[cAop] ?? "").match(/FY 20\d{2}-\d{2}/)?.[0] ?? "";
    }
  });
  if (headerRow < 0 || cAop < 0) {
    return NextResponse.json({ error: "The column headings were not found. Download the template and copy your amounts in." }, { status: 400 });
  }

  const cost = await loadCostConfig(supabase, orgId), { fy } = planYears(cost);
  if (fileYear && fileYear !== fy) return NextResponse.json({ error: `This file is for ${fileYear}, and the AOP in hand is ${fy}. Download a new template and copy your amounts in.` }, { status: 400 });

  const read: Record<string, number> = {};
  let skipped = 0;
  ws.eachRow((row, rn) => {
    if (rn <= headerRow) return;
    const code = String(row.getCell(cCode).value ?? "").trim(), amount = num(row.getCell(cAop).value);
    if (!code) return;
    if (!VALID.has(code)) skipped++;
    else if (amount != null) read[code] = Math.max(0, amount * CR);
  });

  // Heads of a category are stored together, as they share one total in MIS: a head left blank keeps its amount.
  const stamp = new Date().toISOString(), now = headAmounts("plan", cost);
  const cats = new Set(COST_HEADS.filter((h) => read[h.code] != null).map((h) => h.cat));
  const rows = COST_HEADS.filter((h) => cats.has(h.cat)).map((h) => ({ org_id: orgId, profile: "plan", leaf_code: h.code, pct_of_rev: rupeesToPct("plan", read[h.code] ?? now[h.code], cost), updated_by: user.id, updated_at: stamp }));

  if (!rows.length) return NextResponse.json({ error: "No amounts were found in the file." }, { status: 400 });

  const { error } = await supabase.from("cost_config").upsert(rows, { onConflict: "org_id,profile,leaf_code" });
  if (error) { console.error("cost_config.upload", error.message); return NextResponse.json({ error: "The cost percentages were not saved. Please try again." }, { status: 500 }); }

  const heads = Object.keys(read).length;
  await logAudit(supabase, {
    orgId,
    user,
    role,
    action: "cost_config.upload",
    entity: "cost_config",
    summary: `Uploaded the expense heads: ${heads} ${heads === 1 ? "head" : "heads"} updated`,
    metadata: { heads, rows: rows.length, skipped },
  });

  revalidatePath("/", "layout"); // every P&L depends on this
  return NextResponse.json({ ok: true, heads, skipped });
}
