import { NextRequest, NextResponse } from "next/server";
import { readFileSync } from "fs";
import { join } from "path";
import { createClient } from "@/lib/supabase/server";
import { costControlMatrix, COST_CATS } from "@/lib/pl/cost-control";
import { buildCostControlWorkbook } from "@/lib/pl/cost-control-workbook";
import { ALL_MONTHS, closedMonths, monthsLabel, type Dataset } from "@/lib/pl/head-data";
import { fyFor } from "@/lib/dept-costs/model";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { istDate } from "@/lib/dept-costs/timeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const dsParam = (req.nextUrl.searchParams.get("dataset") || "mis").toLowerCase();
  const dataset: Dataset = dsParam === "aop" ? "aop_plan" : "mis_actual";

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
  const orgId = member.org_id;

  const [{ data: bus }, { data: comps }] = await Promise.all([
    supabase.from("business_units").select("id, code, name").eq("org_id", orgId).order("code"),
    supabase.from("companies").select("name").eq("org_id", orgId).eq("is_active", true).order("sort_order"),
  ]);
  const scopes = [{ name: "Edme Platform", isTotal: true }, ...(bus ?? []).map((b: any) => ({ id: b.id as string, name: b.name as string }))];
  const companyName = (comps ?? []).find((c: any) => /insurance brokers/i.test(c.name))?.name ?? "Edme Insurance Brokers Limited";

  const cost = await loadCostConfig(supabase, orgId);
  const months = dataset === "aop_plan" ? ALL_MONTHS : closedMonths(cost);
  const datasetLabel = dataset === "aop_plan" ? `${fyFor(1)} Plan` : `${monthsLabel(cost, months)} Actual`;
  const cats = COST_CATS.map((c) => ({ label: c.label, note: c.note, rows: costControlMatrix(dataset, c.key, scopes, months, cost) }));

  let logo: Buffer | undefined;
  try {
    logo = readFileSync(join(process.cwd(), "public", "edme-logo.png"));
  } catch {
    /* no logo */
  }

  const wb = buildCostControlWorkbook({ datasetLabel, companyName, cats, logo });
  const buf = await wb.xlsx.writeBuffer();
  const stamp = istDate();
  return new NextResponse(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Cost-Control-${dataset === "aop_plan" ? "AOP" : "MIS"}-${stamp}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
