import { NextRequest, NextResponse } from "next/server";
import { readFileSync } from "fs";
import { join } from "path";
import { createClient } from "@/lib/supabase/server";
import { aopYears, controlRows, COST_CATS, monthsIn, notFrozen, SHARED, sharing, type CostCat } from "@/lib/pl/cost-control";
import { ADMIN_COST, frozenNote, PAYROLL_COST } from "@/lib/pl/month-cost";
import { buildCostControlWorkbook, type Side } from "@/lib/pl/cost-control-workbook";
import { hasPay, monthsLabel, type Dataset } from "@/lib/pl/head-data";
import { monthNames } from "@/lib/aop/plan-year";
import { DEPT_COST_TITLE, monthsLabel as monthList } from "@/lib/dept-costs/model";
import { PLATFORM, unitLabel } from "@/lib/scope";
import { rowsOf } from "@/lib/supabase/rows";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { istDate } from "@/lib/dept-costs/timeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The AOP and the actual MIS by month in one workbook. `?aop=next`: with next year's AOP instead of this year's. */
export async function GET(req: NextRequest) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new NextResponse("Your session has ended. Please sign in again.", { status: 401 });

  const { data: member, error: unread } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (unread) throw unread;
  if (!member || (member.role || "").toLowerCase() === "bh") return new NextResponse("You do not have access to this report.", { status: 403 });
  const orgId = member.org_id;

  const [busQ, compsQ, cost] = await Promise.all([
    supabase.from("business_units").select("id, code, name, company_id").eq("org_id", orgId).order("code"),
    supabase.from("companies").select("id, name").eq("org_id", orgId).eq("is_active", true).order("sort_order"),
    loadCostConfig(supabase, orgId),
  ]);
  const bus = rowsOf<{ id: string; code: string; name: string; company_id: string | null }>(busQ as any).map((b) => ({ ...b, name: unitLabel(b) })), companies = rowsOf<{ id: string; name: string }>(compsQ as any);

  const years = aopYears(cost), next = years.length > 1 && req.nextUrl.searchParams.get("aop") === "next", aop = years[next ? 1 : 0], fy = cost.books!.fy;
  const cats = (dataset: Dataset) => COST_CATS.map((c) => ({ label: c.label, rows: controlRows(dataset, c.key, bus, cost) }));
  const actual = cats("mis_actual"), months = actual.flatMap((c) => (c.rows[0] ? monthsIn(c.rows[0]) : [])), last = Math.max(-1, ...months);
  const sides: Side[] = [
    { sheet: "AOP", label: `AOP ${aop.fy}`, months: monthNames(aop.fy), totalLabel: `Total ${aop.fy}`, tone: next ? "plan" : "aop", cats: cats(aop.dataset) },
    { sheet: "Actual MIS", label: `Actual MIS ${fy}`, months: monthNames(fy), totalLabel: last >= 0 ? monthsLabel(cost, [0, last]) : "Total", tone: "full", cats: actual },
  ];
  const how = (dataset: Dataset, cat: CostCat, name: string) => `${name}: Mid Office cost is ${SHARED[sharing(dataset, cat, "mid", cost)]}, Support cost is ${SHARED[sharing(dataset, cat, "support", cost)]}.`;
  const payroll = ([[aop.dataset, "AOP"], ["mis_actual", "Actual MIS"]] as [Dataset, string][]).filter(([d]) => hasPay(d, cost));
  const open = notFrozen(actual.find((c) => c.label === ADMIN_COST)?.rows[0], cost);
  const notes = [
    `Administrative Cost comes from ${DEPT_COST_TITLE}. Direct cost is with the vertical the department chose. Its AOP is as approved by the CFO, spread evenly over the year.`,
    ...(open.length ? [`Administrative Cost of ${monthList(fy, open.map((m) => m + 1))} is not frozen yet, so it is not in the P&L.`] : []), ...[frozenNote(cost.books)].filter(Boolean),
    how(aop.dataset, "admin", "Administrative Cost, AOP"), how("mis_actual", "admin", "Administrative Cost, Actual MIS"),
    ...payroll.map(([d, name]) => how(d, "payroll", `${PAYROLL_COST}, ${name}`)),
    payroll.length ? "Payroll Cost is as Finance entered it, with fixed pay and variable pay apart. Payroll that is not entered, and Travel Cost, come from the ledger and the AOP." : "Payroll Cost and Travel Cost come from the ledger and the AOP.",
  ];

  let logo: Buffer | undefined;
  try {
    logo = readFileSync(join(process.cwd(), "public", "edme-logo.png"));
  } catch {
    /* no logo */
  }

  const owner = new Map(companies.map((c) => [c.id, c.name]));
  const wb = buildCostControlWorkbook({ sides, units: bus.map((b) => ({ id: b.id, name: b.name, company: owner.get(b.company_id ?? "") ?? PLATFORM })), companies: companies.map((c) => c.name), notes, logo });
  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="Cost-Control-AOP-${aop.fy.replace(/\s/g, "-")}-and-Actual-MIS-${istDate()}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
