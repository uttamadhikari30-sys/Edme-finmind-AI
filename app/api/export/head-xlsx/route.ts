import { NextRequest, NextResponse } from "next/server";
import { readFileSync } from "fs";
import { join } from "path";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { computeHead, HEAD_ROWS, type Vals } from "@/lib/pl/head-structure";
import { scopedValues, fyMonthIndex, type Dataset } from "@/lib/pl/head-data";
import { headCell, type HeadCol } from "@/lib/pl/head-render";
import { buildHeadWorkbook, type WbScope, type BlockKinds, type WbBlock } from "@/lib/pl/head-workbook";
import { loadCostConfig } from "@/lib/pl/cost-config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CR = 1e7;
const ALL = Array.from({ length: 12 }, (_, i) => i);
const MON = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];

function misCols(m: Record<string, Vals>): HeadCol[] {
  return [
    { type: "value", key: "actual", label: "Actual", vals: m.actual },
    { type: "value", key: "aop", label: "AOP", vals: m.aop },
    { type: "varPct", key: "varpct", label: "Var %", a: m.actual, b: m.aop },
    { type: "value", key: "py", label: "Prior Year", vals: m.py },
    { type: "varPct", key: "yoy", label: "YoY %", a: m.actual, b: m.py },
  ];
}
function aopCols(m: Record<string, Vals>, planFy: string, basisFy: string): HeadCol[] {
  return [
    { type: "value", key: "plan", label: `${planFy} Plan`, vals: m.plan },
    { type: "value", key: "pyact", label: `${basisFy} Actual`, vals: m.basis },
    { type: "value", key: "pyaop", label: `${basisFy} AOP`, vals: m.basisAop },
    { type: "varPct", key: "growth", label: "Growth %", a: m.plan, b: m.basis, neutral: true },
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

  const [{ data: bus }, { data: comps }, linesRes] = await Promise.all([
    supabase.from("business_units").select("id, code, name, manager_user_id").eq("org_id", orgId).order("code"),
    supabase.from("companies").select("name, short_code, sort_order").eq("org_id", orgId).eq("is_active", true).order("sort_order"),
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
  (linesRes ?? []).forEach((r: any) => {
    if (r.chart_of_accounts.account_type !== "revenue") return;
    const net = Number(r.credit_amount) - Number(r.debit_amount);
    totalRev += net;
    if (r.business_unit_id) revByBu[r.business_unit_id] = (revByBu[r.business_unit_id] ?? 0) + net;
  });
  const shareOf = (id: string) => (totalRev > 0 && revByBu[id] ? revByBu[id] / totalRev : 0);

  let scopeList: { name: string; share: number; id?: string }[] = [{ name: "Edme Platform", share: 1 }];
  if (role === "bh") {
    const mine = (bus ?? []).find((b: any) => b.manager_user_id === user.id);
    scopeList = mine ? [{ name: (mine as any).name, share: shareOf((mine as any).id), id: (mine as any).id }] : scopeList;
  } else {
    for (const b of bus ?? []) scopeList.push({ name: (b as any).name, share: shareOf((b as any).id), id: (b as any).id });
  }

  const companyNames = ["Edme Platform", ...((comps ?? []).map((c: any) => c.name as string))];
  const companyName = (comps ?? []).find((c: any) => /insurance brokers/i.test(c.name))?.name ?? "Edme Insurance Brokers Limited";

  const cost = await loadCostConfig(supabase, orgId);
  const scaled = (ds: Dataset, idx: number[], s: { share: number; id?: string }): Vals => computeHead(scopedValues(ds, idx, cost, s.share, s.id ? [s.id] : undefined));

  const cur = fyMonthIndex(new Date());
  const ytdIdx = cur > 0 ? Array.from({ length: cur }, (_, i) => i) : [0];

  let blocks: WbBlock[];
  let kinds: BlockKinds = {};
  let scopes: WbScope[];

  if (kind === "aop") {
    blocks = [{ key: "main", label: "FY 2027-28 Annual Operating Plan", columns: aopCols({} as any, "FY 2027-28", "FY 2026-27").map((c) => ({ key: c.key, label: c.label })) }];
    scopes = scopeList.map((s) => {
      const cols = aopCols({ plan: scaled("aop_plan", ALL, s), basis: scaled("mis_actual", ALL, s), basisAop: scaled("mis_aop", ALL, s) }, "FY 2027-28", "FY 2026-27");
      const { values, kinds: kk } = colValues(cols);
      kinds.main = kk;
      return { name: s.name, data: { main: values } };
    });
  } else if (kind === "mom") {
    const now = new Date();
    const fyStart = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    const yrOf = (idx: number) => (idx <= 8 ? fyStart : fyStart + 1);
    const momMeta = [...ALL.map((m) => ({ key: `m${m}`, label: `${MON[m]} ${String(yrOf(m)).slice(2)}` })), { key: "fy", label: "FY Total" }];
    blocks = [{ key: "mom", label: `FY ${fyStart}-${String(fyStart + 1).slice(2)} · Month-on-Month`, columns: momMeta }];
    scopes = scopeList.map((s) => {
      const cols = [
        ...ALL.map((m) => ({ type: "value" as const, key: `m${m}`, label: MON[m], vals: scaled("mis_actual", [m], s) })),
        { type: "value" as const, key: "fy", label: "FY Total", vals: scaled("mis_actual", ALL, s) },
      ];
      const { values, kinds: kk } = colValues(cols);
      kinds.mom = kk;
      return { name: s.name, data: { mom: values } };
    });
  } else {
    const now = new Date();
    const fyStart = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
    const yrOf = (idx: number) => (idx <= 8 ? fyStart : fyStart + 1); // Apr(0)…Dec(8)=fyStart; Jan–Mar=+1
    const ftmLabel = `FTM — ${MON[cur]} ${yrOf(cur)}`;
    const ytdLabel = cur > 0 ? `YTD — Apr ${fyStart}–${MON[cur - 1]} ${yrOf(cur - 1)}` : `YTD — Apr ${fyStart}`;
    const colMeta = misCols({} as any).map((c) => ({ key: c.key, label: c.label }));
    blocks = [
      { key: "ftm", label: ftmLabel, columns: colMeta },
      { key: "ytd", label: ytdLabel, columns: colMeta },
    ];
    scopes = scopeList.map((s) => {
      const ftm = misCols({ actual: scaled("mis_actual", [cur], s), aop: scaled("mis_aop", [cur], s), py: scaled("mis_py", [cur], s) });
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
  const subtitle = "contribution-margin head structure";
  const wb = buildHeadWorkbook({ title, subtitle, companyName, companyNames, blocks, kinds, scopes, logo });

  const buf = await wb.xlsx.writeBuffer();
  const stamp = new Date().toISOString().slice(0, 10);
  const fname = `${kind === "aop" ? "AOP" : kind === "mom" ? "MOM" : "MIS"}-PL-Head-${stamp}.xlsx`;
  return new NextResponse(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${fname}"`,
      "Cache-Control": "no-store",
    },
  });
}
