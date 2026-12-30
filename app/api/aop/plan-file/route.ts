import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import { createClient } from "@/lib/supabase/server";
import { buildPlanFile, readPlanFile, type Product } from "@/lib/aop/plan-file";
import { lineKey, type PlanLine } from "@/lib/aop/plan-line";
import { planYear, yearBeside } from "@/lib/aop/plan-year";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The client plan as Excel. With a file it is read and returned for checking on screen; with
 *  lines, the Excel of those lines comes back. Neither saves anything. */
export async function POST(req: NextRequest) {
  const supabase = createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });
  const { data: member } = await supabase.from("org_members").select("org_id").eq("user_id", user.id).limit(1).maybeSingle();
  if (!member) return NextResponse.json({ error: "Your account is not linked to an organisation." }, { status: 403 });
  const [{ data, error }, plan] = await Promise.all([supabase.from("product_lines").select("id, code, name").eq("org_id", (member as any).org_id).order("code"), planYear(supabase, (member as any).org_id).catch(() => null)]);
  if (error || !plan) return NextResponse.json({ error: "The products could not be read. Please try again." }, { status: 500 });
  const products = (data ?? []) as Product[], years: [string, string, string] = [yearBeside(plan.fy, -2), plan.basis, plan.fy];

  if ((req.headers.get("content-type") ?? "").startsWith("multipart/form-data")) {
    const file = (await req.formData()).get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Please choose an Excel file." }, { status: 400 });
    if (file.size > 5e6) return NextResponse.json({ error: "The file is larger than 5 MB." }, { status: 400 });
    const read = await readPlanFile(await file.arrayBuffer(), products, years);
    return "errors" in read ? NextResponse.json({ errors: read.errors }, { status: 422 }) : NextResponse.json({ ok: true, rows: read.rows });
  }

  const body = (await req.json().catch(() => ({}))) as { vertical?: string; lines?: PlanLine[] };
  const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0), known = new Set(products.map((p) => p.id)), seen = new Set<string>();
  const lines = (Array.isArray(body.lines) ? body.lines : []).slice(0, 2000).filter((l) => l && known.has(l.product_line_id) && !seen.has(lineKey(l)) && seen.add(lineKey(l))).map((l): PlanLine => ({
    client_id: l.client_id ?? null, client: String(l.client ?? "").slice(0, 200), product_line_id: l.product_line_id, product: String(l.product ?? ""), basis: l.basis === "new" ? "new" : "renewal",
    last_year_premium: n(l.last_year_premium), ytd_actual: n(l.ytd_actual), est_dec: n(l.est_dec), est_jan: n(l.est_jan), est_feb: n(l.est_feb), est_mar: n(l.est_mar),
    planned_premium: n(l.planned_premium), brokerage_pct: n(l.brokerage_pct), irdai_pct: n(l.irdai_pct), conversion_pct: n(l.conversion_pct),
  }));
  const vertical = String(body.vertical ?? "Vertical").slice(0, 100), logo = await readFile(path.join(process.cwd(), "public", "edme-logo.png")).catch(() => undefined);
  const out = await buildPlanFile({ vertical, years, lines, products, logo }).xlsx.writeBuffer();
  return new NextResponse(out as ArrayBuffer, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="client-plan.xlsx"', "Cache-Control": "no-store" } });
}
