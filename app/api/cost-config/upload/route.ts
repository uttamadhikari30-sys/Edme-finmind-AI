import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import ExcelJS from "exceljs";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";
import { headAmounts, loadCostConfig, rupeesToPct, type CostProfile } from "@/lib/pl/cost-config";
import { COST_HEADS } from "@/lib/pl/cost-control";
import { COST_LEAVES } from "@/lib/pl/head-structure";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CR = 1e7;
const PROPAGATE = ["/cost-control", "/pl", "/aop-management-pl", "/management-pl-mom"];
const VALID = new Set<string>(COST_LEAVES);

const norm = (v: any) => String(v ?? "").trim().toLowerCase();
const num = (v: any) => {
  if (v && typeof v === "object" && "result" in v) v = (v as any).result;
  const n = Number(String(v ?? "").replace(/[^0-9.\-]/g, ""));
  return Number.isFinite(n) ? n : null;
};

/**
 * POST /api/cost-config/upload  (multipart: file=<xlsx>)
 * Parses the Cost Control template and upserts every matched head for both
 * profiles, converting the company ₹ Cr amounts to % of revenue. Matched by the
 * CODE column (label fallback). One upload flows to MIS, AOP, MoM & the assistant.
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
  if (!["owner", "finance"].includes(role)) {
    return NextResponse.json({ error: "Only Finance or the Owner can upload expense heads." }, { status: 403 });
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
  const ws = wb.getWorksheet("Cost Heads") ?? wb.worksheets[0];
  if (!ws) return NextResponse.json({ error: "The workbook has no worksheet." }, { status: 400 });

  // Locate the header row and the columns we need.
  let headerRow = -1;
  let cCode = -1, cMis = -1, cAop = -1, cHead = -1;
  ws.eachRow((row, rn) => {
    if (headerRow > 0) return;
    const cells = (row.values as any[]) ?? [];
    const idxOf = (pred: (s: string) => boolean) => cells.findIndex((v) => pred(norm(v)));
    const code = idxOf((s) => s === "code");
    if (code > 0) {
      headerRow = rn;
      cCode = code;
      cHead = idxOf((s) => s === "head");
      cMis = idxOf((s) => s.includes("mis"));
      cAop = idxOf((s) => s.includes("aop") || s.includes("plan"));
    }
  });
  if (headerRow < 0 || cMis < 0 || cAop < 0) {
    return NextResponse.json({ error: "Template header not found (need CODE, MIS ACTUAL, AOP PLAN columns)." }, { status: 400 });
  }

  const read: Record<CostProfile, Record<string, number>> = { actual: {}, plan: {} };
  let skipped = 0;
  ws.eachRow((row, rn) => {
    if (rn <= headerRow) return;
    const cell = (i: number) => (i > 0 ? row.getCell(i).value : null);
    let code = String(cell(cCode) ?? "").trim();
    if (!VALID.has(code) && cHead > 0) code = ""; // only CODE match supported
    if (!VALID.has(code)) {
      if (String(cell(cCode) ?? "").trim() || num(cell(cMis)) != null) skipped++;
      return;
    }
    const mis = num(cell(cMis));
    const aop = num(cell(cAop));
    if (mis != null) read.actual[code] = Math.max(0, mis * CR);
    if (aop != null) read.plan[code] = Math.max(0, aop * CR);
  });

  // Heads of a category are stored together, as they share one total: a head left blank keeps its amount.
  const cost = await loadCostConfig(supabase, orgId), stamp = new Date().toISOString();
  const rows = (["actual", "plan"] as const).flatMap((profile) => {
    const now = headAmounts(profile, cost), cats = new Set(COST_HEADS.filter((h) => read[profile][h.code] != null).map((h) => h.cat));
    return COST_HEADS.filter((h) => cats.has(h.cat)).map((h) => ({ org_id: orgId, profile, leaf_code: h.code, pct_of_rev: rupeesToPct(profile, read[profile][h.code] ?? now[h.code], cost), updated_by: user.id, updated_at: stamp }));
  });

  if (!rows.length) return NextResponse.json({ error: "No valid rows found in the template." }, { status: 400 });

  const { error } = await supabase.from("cost_config").upsert(rows, { onConflict: "org_id,profile,leaf_code" });
  if (error) { console.error("cost_config.upload", error.message); return NextResponse.json({ error: "The cost percentages were not saved. Please try again." }, { status: 500 }); }

  const heads = new Set([...Object.keys(read.actual), ...Object.keys(read.plan)]);
  await logAudit(supabase, {
    orgId,
    user,
    role,
    action: "cost_config.upload",
    entity: "cost_config",
    summary: `Uploaded cost template — ${heads.size} head${heads.size === 1 ? "" : "s"} updated`,
    metadata: { heads: heads.size, rows: rows.length, skipped },
  });

  for (const p of PROPAGATE) revalidatePath(p);
  return NextResponse.json({ ok: true, heads: heads.size, skipped });
}
