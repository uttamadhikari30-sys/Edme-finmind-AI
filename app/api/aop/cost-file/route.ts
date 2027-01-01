import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import { createClient } from "@/lib/supabase/server";
import { buildCostFile, readCostFile } from "@/lib/aop/cost-file";
import { costed, type CostLine } from "@/lib/aop/cost-line";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The cost plan as Excel. With a file it is read and returned for checking on screen; with
 *  lines, the Excel of those lines comes back. Neither saves anything. */
export async function POST(req: NextRequest) {
  const supabase = createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });
  const { data: member } = await supabase.from("org_members").select("org_id").eq("user_id", user.id).limit(1).maybeSingle();
  if (!member) return NextResponse.json({ error: "Your account is not linked to an organisation." }, { status: 403 });

  if ((req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
    const form = await req.formData(), file = form.get("file"), fy = String(form.get("fiscal_year") ?? "");
    if (!(file instanceof File)) return NextResponse.json({ error: "Please choose an Excel file." }, { status: 400 });
    if (file.size > 5e6) return NextResponse.json({ error: "The file is larger than 5 MB." }, { status: 400 });
    const read = await readCostFile(await file.arrayBuffer(), /^FY \d{4}-\d{2}$/.test(fy) ? fy : undefined);
    return "errors" in read ? NextResponse.json({ errors: read.errors }, { status: 422 }) : NextResponse.json({ ok: true, rows: read.rows });
  }

  const body = (await req.json().catch(() => ({}))) as { vertical?: string; fiscal_year?: string; lines?: CostLine[] };
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
  const lines = (Array.isArray(body.lines) ? body.lines : []).slice(0, 500).filter((l) => l && (l.label || l.amount)).map((l) => costed({
    category: l.category === "hiring" ? "hiring" : "direct", label: String(l.label ?? "").slice(0, 200), headcount: n(l.headcount), ctc_fixed: n(l.ctc_fixed), ctc_variable: n(l.ctc_variable), ctc_annual: 0, start_month: Math.min(12, Math.max(1, Math.round(n(l.start_month)) || 1)), amount: n(l.amount),
  }));
  const vertical = String(body.vertical ?? "Vertical").slice(0, 100), fy = /^FY \d{4}-\d{2}$/.test(String(body.fiscal_year)) ? String(body.fiscal_year) : "";
  const logo = await readFile(path.join(process.cwd(), "public", "edme-logo.png")).catch(() => undefined);
  const out = await buildCostFile({ vertical, fy, lines, logo }).xlsx.writeBuffer();
  return new NextResponse(out as ArrayBuffer, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="cost-plan.xlsx"', "Cache-Control": "no-store" } });
}
