import { NextRequest, NextResponse } from "next/server";
import { readFileSync } from "fs";
import { join } from "path";
import { createClient } from "@/lib/supabase/server";
import { computeHead, HEAD_ROWS, type Vals } from "@/lib/pl/head-structure";
import { booksOf, scopedValues, ALL_MONTHS, closedMonths, latestMonth, monthsLabel, planYears, standing, type Dataset } from "@/lib/pl/head-data";
import { aopColumns, hasPrior, headCell, MONTHLY, monthColumns, priorColumns, type HeadCol } from "@/lib/pl/head-render";
import { buildHeadWorkbook, type WbScope, type BlockKinds, type WbBlock } from "@/lib/pl/head-workbook";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { istDate } from "@/lib/dept-costs/timeline";
import { loadPlanLines } from "@/lib/aop/plan-lines";
import { beforeAndAfter, impactByUnit } from "@/lib/pl/paper";
import { groupValue, totalName } from "@/lib/groups";
import { loadStructureFor } from "@/lib/groups-load";
import { myVerticals } from "@/lib/own-vertical";
import { PLATFORM, scopeIds, unitLabel } from "@/lib/scope";
import { isOf, rowsOf } from "@/lib/supabase/rows";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CR = 1e7;

function misCols(m: Record<string, Vals>, prior: boolean): HeadCol[] {
  return [
    { type: "value", key: "actual", label: "Actual", vals: m.actual, mark: "act" },
    { type: "value", key: "aop", label: "AOP", vals: m.aop, mark: "aop" },
    { type: "varPct", key: "varpct", label: "Variance %", a: m.actual, b: m.aop },
    ...(prior ? priorColumns(m.actual, m.py) : []),
  ];
}

const meta = (c: HeadCol) => ({ key: c.key, label: c.label, mark: c.mark });

/** The full year as on the page: the Latest Estimate against the AOP, beside the actual to date. A part of the year is never set against all of it. */
function yearCols(m: Record<string, Vals>, prior: boolean): HeadCol[] {
  return [
    { type: "value", key: "actual", label: "Actual to date", vals: m.actual, mark: "act" },
    { type: "value", key: "le", label: "Latest Estimate", vals: m.le },
    { type: "value", key: "aop", label: "AOP", vals: m.aop, mark: "aop" },
    { type: "varPct", key: "varpct", label: "Variance %", a: m.le, b: m.aop },
    ...(prior ? priorColumns(m.le, m.py) : []),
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
  if (!user) return new NextResponse("Please sign in again.", { status: 401 });

  const { data: member } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle()) as { data: { org_id: string; role: string } | null };
  if (!member) return new NextResponse("Your login has no access to this report.", { status: 403 });
  const orgId = member.org_id;
  const role = (member.role || "").toLowerCase();

  const mine = role === "bh" ? await myVerticals(supabase, orgId, user.id) : null;
  if (mine && !mine.ids.length) return new NextResponse("No vertical is assigned to you yet.", { status: 403 });
  const [unitsQ, companiesQ, structure] = await Promise.all([
    supabase.from("business_units").select("id, code, name, company_id").eq("org_id", orgId).order("code"),
    supabase.from("companies").select("id, name").eq("org_id", orgId).eq("is_active", true).order("sort_order"),
    loadStructureFor(supabase, orgId, mine),
  ]);
  const units = rowsOf(unitsQ).filter((b) => isOf(mine?.only, b.id)), companies = rowsOf(companiesQ);
  // The first sheet is the platform, or for a Managing Director all their verticals, which are not told apart by company.
  const team = totalName(structure), first = team ?? PLATFORM;
  const scopeOf = (b: any) => ({ at: b.id as string, kind: "vertical" as const, name: unitLabel(b), company: team ?? ((companies.find((c) => c.id === b.company_id)?.name ?? PLATFORM) as string), ids: [b.id as string] });

  let scopeList: (Omit<WbScope, "data"> & { ids?: string[]; /** Its value in the filter of the page. */ at: string })[];
  if (!structure) scopeList = units.map(scopeOf);
  else {
    scopeList = [
      { at: "", kind: "platform", name: first, company: first, ids: mine?.ids },
      ...(team ? [] : companies).map((c) => ({ at: `company ${c.id}`, kind: "company" as const, name: c.name, company: c.name, ids: scopeIds(units as any[], c.id, "") })),
      // The groups of the filter on screen. A vertical may have the name of one, so the list says what kind it is.
      ...structure.groupings.filter((g) => g.id !== "company").flatMap((g) => g.groups.filter((x) => x.units.length).map((x) => ({ at: groupValue(g.id, x.id), kind: "group" as const, name: `${x.name} (${g.name})`, company: first, ids: x.units }))),
      ...units.map(scopeOf),
    ];
  }

  // The first sheet opens on what is chosen on the page; its two lists lead to everything else.
  const chosen = (k: string) => req.nextUrl.searchParams.get(k) ?? "", co = companies.find((c) => c.id === chosen("company")), place = Math.max(0, scopeList.findIndex((s) => s.at === (chosen("vertical") || (co ? `company ${co.id}` : ""))));
  const start = { place, company: !team && co && scopeList[place]?.kind !== "group" ? (co.name as string) : first };

  const cost = await loadCostConfig(supabase, orgId, mine?.only, { aop: kind === "aop" });
  const scaled = (ds: Dataset, idx: number[], s: { ids?: string[] }): Vals => computeHead(scopedValues(ds, idx, cost, s.ids));

  const ftmIdx = latestMonth(cost), ytdIdx = closedMonths(cost), { fy: planFy, basis: basisFy } = planYears(cost);

  let blocks: WbBlock[];
  const kinds: BlockKinds = {};
  // A cell is of the same kind in every scope, and blank only where none of them has a figure.
  const add = (block: string, cols: HeadCol[]) => {
    const { values, kinds: mine } = colValues(cols), all = (kinds[block] ??= {});
    for (const c in mine) all[c] = mine[c].map((k, i) => (k !== "blank" ? k : all[c]?.[i] ?? k));
    return values;
  };
  const head = ({ ids, at, ...s }: (typeof scopeList)[number]) => s;
  let scopes: WbScope[];

  if (kind === "aop") {
    const paper = req.nextUrl.searchParams.get("view") === "paper", impact = impactByUnit(await loadPlanLines(supabase, orgId, planFy, mine?.only));
    blocks = [{ key: "main", label: `${planFy} Annual Operating Plan`, columns: aopColumns({} as any, paper, planFy, basisFy).map(meta) }];
    scopes = scopeList.map((s) => {
      const sides = beforeAndAfter(scopedValues("aop_plan", ALL_MONTHS, cost, s.ids), impact, booksOf("aop_plan", cost), s.ids);
      const cols = aopColumns({ before: computeHead(sides.before), after: computeHead(sides.after), basis: scaled("mis_le", ALL_MONTHS, s), basisAop: scaled("mis_aop", ALL_MONTHS, s) }, paper, planFy, basisFy);
      return { ...head(s), data: { main: add("main", cols) } };
    });
  } else if (kind === "mom") {
    const show = MONTHLY(cost).find((c) => c.id === req.nextUrl.searchParams.get("of")) ?? { id: "mis_actual" as const, label: `${cost.books?.fy} Actual` };
    const momMeta = monthColumns(() => ({}), cost, show.id).map(meta);
    blocks = [{ key: "mom", label: `${show.label} by month`, columns: momMeta }];
    scopes = scopeList.map((s) => ({ ...head(s), data: { mom: add("mom", monthColumns((idx) => scaled(show.id, idx, s), cost, show.id)) } }));
  } else {
    const label = (idx: number[]) => { const state = standing(cost, idx); return `${monthsLabel(cost, idx)}${state && ` (${state.toLowerCase()})`}`; };
    const ftmLabel = `FTM — ${label(ftmIdx)}`;
    const ytdLabel = `YTD — ${label(ytdIdx)}`;
    const prior = hasPrior(cost), colMeta = misCols({} as any, prior).map(meta), full = chosen("scope") === "fy";
    blocks = [
      ...(full ? [{ key: "fy", label: `Full Year — ${cost.books?.fy ?? ""}, Latest Estimate against AOP`, columns: yearCols({} as any, prior).map(meta) }] : []),
      { key: "ftm", label: ftmLabel, columns: colMeta },
      { key: "ytd", label: ytdLabel, columns: colMeta },
    ];
    scopes = scopeList.map((s) => {
      const ftm = misCols({ actual: scaled("mis_actual", ftmIdx, s), aop: scaled("mis_aop", ftmIdx, s), py: scaled("mis_py", ftmIdx, s) }, prior);
      const ytd = misCols({ actual: scaled("mis_actual", ytdIdx, s), aop: scaled("mis_aop", ytdIdx, s), py: scaled("mis_py", ytdIdx, s) }, prior);
      const year = full ? { fy: add("fy", yearCols({ actual: scaled("mis_actual", ytdIdx, s), le: scaled("mis_le", ALL_MONTHS, s), aop: scaled("mis_aop", ALL_MONTHS, s), py: scaled("mis_py", ALL_MONTHS, s) }, prior)) } : {};
      return { ...head(s), data: { ...year, ftm: add("ftm", ftm), ytd: add("ytd", ytd) } };
    });
  }

  let logo: Buffer | undefined;
  try {
    logo = readFileSync(join(process.cwd(), "public", "edme-logo.png"));
  } catch {
    /* no logo */
  }

  const title = kind === "aop" ? "AOP P&L (Yearly)" : kind === "mom" ? "AOP P&L (Monthly)" : "MIS P&L — Management";
  const subtitle = "Contribution-margin structure";
  const wb = buildHeadWorkbook({ title, subtitle, blocks, kinds, scopes, start, logo });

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
