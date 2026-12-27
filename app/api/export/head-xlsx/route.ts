import { NextRequest, NextResponse } from "next/server";
import { readFileSync } from "fs";
import { join } from "path";
import { createClient } from "@/lib/supabase/server";
import { computeHead, HEAD_ROWS, type Vals } from "@/lib/pl/head-structure";
import { scopedValues, ALL_MONTHS, closedMonths, latestMonth, monthsLabel, type Dataset } from "@/lib/pl/head-data";
import { fyFor } from "@/lib/dept-costs/model";
import { aopColumns, headCell, monthColumns, type HeadCol } from "@/lib/pl/head-render";
import { buildHeadWorkbook, type WbScope, type BlockKinds, type WbBlock } from "@/lib/pl/head-workbook";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { istDate } from "@/lib/dept-costs/timeline";
import { loadPlanLines } from "@/lib/aop/plan-lines";
import { beforeAndAfter, impactByUnit } from "@/lib/pl/paper";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CR = 1e7;

function misCols(m: Record<string, Vals>): HeadCol[] {
  return [
    { type: "value", key: "actual", label: "Actual", vals: m.actual },
    { type: "value", key: "aop", label: "AOP", vals: m.aop },
    { type: "varPct", key: "varpct", label: "Var %", a: m.actual, b: m.aop },
    { type: "value", key: "py", label: "Prior Year", vals: m.py },
    { type: "varPct", key: "yoy", label: "YoY %", a: m.actual, b: m.py },
  ];
}

function colValues(cols: HeadCol[]) {
  const values: Record<string, (number | null)[]> = {};
  const kinds: Record<string, ("currency" | "pct" | "pp" | "blank")[]> = {};
  cols.forEach((col) => {
    values[col.key] = [];
    kinds[col.key] = [];
    HEAD_ROWS.forEach((row, i) => {
      const cell = headCell(col, row);
      kinds[col.key][i] = cell.kind;
      values[col.key][i] = cell.num == null || cell.kind === "blank" ? null : cell.kind === "currency" ? cell.num / CR : cell.num;
    });
  });
  return { values, kinds };
}

export async function GET(req: NextRequest) {
  const kp = (req.nextUrl.searchParams.get("kind") || "mis").toLowerCase();
  const kind = kp === "aop" ? "aop" : kp === "mom" ? "mom" : "mis";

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
  const orgId = member.org_id;
  const role = (member.role || "").toLowerCase();

  const [{ data: bus }, { data: comps }] = await Promise.all([
    supabase.from("business_units").select("id, code, name, manager_user_id").eq("org_id", orgId).order("code"),
    supabase.from("companies").select("name, short_code, sort_order").eq("org_id", orgId).eq("is_active", true).order("sort_order"),
  ]);

  let scopeList: { name: string; id?: string }[] = [{ name: "Edme Platform" }];
  if (role === "bh") {
    const mine = (bus ?? []).find((b: any) => b.manager_user_id === user.id);
    if (!mine) return new NextResponse("No vertical is assigned to you yet.", { status: 403 });
    scopeList = [{ name: (mine as any).name, id: (mine as any).id }];
  } else {
    for (const b of bus ?? []) scopeList.push({ name: (b as any).name, id: (b as any).id });
  }

  const companyNames = ["Edme Platform", ...((comps ?? []).map((c: any) => c.name as string))];
  const companyName = (comps ?? []).find((c: any) => /insurance brokers/i.test(c.name))?.name ?? "Edme Insurance Brokers Limited";

  const cost = await loadCostConfig(supabase, orgId, role === "bh" ? scopeList[0].id : undefined);
  const scaled = (ds: Dataset, idx: number[], s: { id?: string }): Vals => computeHead(scopedValues(ds, idx, cost, s.id ? [s.id] : undefined));

  const ftmIdx = latestMonth(cost), ytdIdx = closedMonths(cost), thisFy = fyFor(0), nextFy = fyFor(1);

  let blocks: WbBlock[];
  let kinds: BlockKinds = {};
  let scopes: WbScope[];

  if (kind === "aop") {
    const paper = req.nextUrl.searchParams.get("view") === "paper", impact = impactByUnit(await loadPlanLines(supabase, orgId, nextFy));
    blocks = [{ key: "main", label: `${nextFy} Annual Operating Plan`, columns: aopColumns({} as any, paper, nextFy, thisFy).map((c) => ({ key: c.key, label: c.label })) }];
    scopes = scopeList.map((s) => {
      const scope = s.id ? [s.id] : undefined, sides = beforeAndAfter(scopedValues("aop_plan", ALL_MONTHS, cost, scope), impact, cost.books, scope);
      const cols = aopColumns({ before: computeHead(sides.before), after: computeHead(sides.after), basis: scaled("mis_le", ALL_MONTHS, s), basisAop: scaled("mis_aop", ALL_MONTHS, s) }, paper, nextFy, thisFy);
      const { values, kinds: kk } = colValues(cols);
      kinds.main = kk;
      return { name: s.name, data: { main: values } };
    });
  } else if (kind === "mom") {
    const momMeta = monthColumns(() => ({}), cost).map((c) => ({ key: c.key, label: c.label }));
    blocks = [{ key: "mom", label: `${thisFy} · Month-on-Month`, columns: momMeta }];
    scopes = scopeList.map((s) => {
      const { values, kinds: kk } = colValues(monthColumns((idx) => scaled("mis_actual", idx, s), cost));
      kinds.mom = kk;
      return { name: s.name, data: { mom: values } };
    });
  } else {
    const ftmLabel = `FTM — ${monthsLabel(cost, ftmIdx)}`;
    const ytdLabel = `YTD — ${monthsLabel(cost, ytdIdx)}`;
    const colMeta = misCols({} as any).map((c) => ({ key: c.key, label: c.label }));
    blocks = [
      { key: "ftm", label: ftmLabel, columns: colMeta },
      { key: "ytd", label: ytdLabel, columns: colMeta },
    ];
    scopes = scopeList.map((s) => {
      const ftm = misCols({ actual: scaled("mis_actual", ftmIdx, s), aop: scaled("mis_aop", ftmIdx, s), py: scaled("mis_py", ftmIdx, s) });
      const ytd = misCols({ actual: scaled("mis_actual", ytdIdx, s), aop: scaled("mis_aop", ytdIdx, s), py: scaled("mis_py", ytdIdx, s) });
      const fv = colValues(ftm);
      const yv = colValues(ytd);
      kinds.ftm = fv.kinds;
      kinds.ytd = yv.kinds;
      return { name: s.name, data: { ftm: fv.values, ytd: yv.values } };
    });
  }

  let logo: Buffer | undefined;
  try {
    logo = readFileSync(join(process.cwd(), "public", "edme-logo.png"));
  } catch {
    /* no logo */
  }

  const title = kind === "aop" ? "AOP P&L — Management" : kind === "mom" ? "Management P&L — Month-on-Month" : "MIS P&L — Management";
  const subtitle = "Contribution-margin structure";
  const wb = buildHeadWorkbook({ title, subtitle, companyName, companyNames, blocks, kinds, scopes, logo });

  const buf = await wb.xlsx.writeBuffer();
  const stamp = istDate();
  const fname = `${kind === "aop" ? "AOP" : kind === "mom" ? "MOM" : "MIS"}-PL-Head-${stamp}.xlsx`;
  return new NextResponse(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${fname}"`,
      "Cache-Control": "no-store",
    },
  });
}
