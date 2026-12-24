import { NextRequest, NextResponse } from "next/server";
import { readFileSync } from "fs";
import { join } from "path";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { costControlMatrix, COST_CATS } from "@/lib/pl/cost-control";
import { buildCostControlWorkbook } from "@/lib/pl/cost-control-workbook";
import type { Dataset } from "@/lib/pl/head-data";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { istDate } from "@/lib/dept-costs/timeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const dsParam = (req.nextUrl.searchParams.get("dataset") || "mis").toLowerCase();
  const dataset: Dataset = dsParam === "aop" ? "aop_plan" : "mis_actual";
  const datasetLabel = dataset === "aop_plan" ? "FY 2027-28 Plan" : "FY 2026-27 Actual";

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

  const [{ data: bus }, { data: comps }, lines] = await Promise.all([
    supabase.from("business_units").select("id, code, name").eq("org_id", orgId).order("code"),
    supabase.from("companies").select("name").eq("org_id", orgId).eq("is_active", true).order("sort_order"),
    fetchAll((from, to) =>
      supabase
        .from("journal_entry_lines")
        .select(`id, business_unit_id, debit_amount, credit_amount, chart_of_accounts!inner(account_type), journal_entries!inner(status, org_id)`)
        .eq("journal_entries.status", "posted")
        .eq("journal_entries.org_id", orgId)
        .order("id", { ascending: true })
        .range(from, to)
    ),
  ]);
  const revByBu: Record<string, number> = {};
  let totalRev = 0;
  (lines ?? []).forEach((r: any) => {
    if (r.chart_of_accounts.account_type !== "revenue") return;
    const net = Number(r.credit_amount) - Number(r.debit_amount);
    totalRev += net;
    if (r.business_unit_id) revByBu[r.business_unit_id] = (revByBu[r.business_unit_id] ?? 0) + net;
  });
  const scopes = [
    { name: "Edme Platform", share: 1, isTotal: true },
    ...(bus ?? []).map((b: any) => ({ id: b.id as string, name: b.name as string, share: totalRev > 0 && revByBu[b.id] ? revByBu[b.id] / totalRev : 0 })),
  ];
  const companyName = (comps ?? []).find((c: any) => /insurance brokers/i.test(c.name))?.name ?? "Edme Insurance Brokers Limited";

  const cost = await loadCostConfig(supabase, orgId);
  const cats = COST_CATS.map((c) => ({ label: c.label, note: c.note, rows: costControlMatrix(dataset, c.key, scopes, cost) }));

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
