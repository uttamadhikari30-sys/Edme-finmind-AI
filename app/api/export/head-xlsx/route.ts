import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { computeHead, scaleLeaves, HEAD_ROWS, type Vals } from "@/lib/pl/head-structure";
import { getHeadValues, fyMonthIndex, type Dataset } from "@/lib/pl/head-data";
import { headCell, type HeadCol } from "@/lib/pl/head-render";
import { buildHeadWorkbook, type ScopeData, type CellKindGrid, type WbColumn } from "@/lib/pl/head-workbook";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CR = 1e7;
const ALL = Array.from({ length: 12 }, (_, i) => i);

// Build the column set for a scope's computed head maps.
function misColumns(m: Record<string, Vals>): HeadCol[] {
  return [
    { type: "value", key: "actual", label: "Actual", vals: m.actual },
    { type: "value", key: "aop", label: "AOP", vals: m.aop },
    { type: "varAmt", key: "var", label: "Var ₹", a: m.actual, b: m.aop },
    { type: "varPct", key: "varpct", label: "Var %", a: m.actual, b: m.aop },
    { type: "value", key: "py", label: "Prior Year", vals: m.py },
    { type: "varPct", key: "yoy", label: "YoY %", a: m.actual, b: m.py },
    { type: "value", key: "le", label: "LE (FY)", vals: m.le },
    { type: "varPct", key: "leaop", label: "LE vs AOP %", a: m.le, b: m.aopFY },
  ];
}
function aopColumns(m: Record<string, Vals>, planFy: string, basisFy: string): HeadCol[] {
  return [
    { type: "value", key: "plan", label: `${planFy} Plan`, vals: m.plan },
    { type: "value", key: "pyact", label: `${basisFy} Actual`, vals: m.basis },
    { type: "value", key: "pyaop", label: `${basisFy} AOP`, vals: m.basisAop },
    { type: "varPct", key: "growth", label: "Growth %", a: m.plan, b: m.basis, neutral: true },
  ];
}

export async function GET(req: NextRequest) {
  const kind = (req.nextUrl.searchParams.get("kind") || "mis").toLowerCase() === "aop" ? "aop" : "mis";
  const scopeParam = (req.nextUrl.searchParams.get("scope") || "fy").toLowerCase();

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

  // Verticals + per-vertical revenue share from the ledger.
  const [{ data: bus }, linesRes] = await Promise.all([
    supabase.from("business_units").select("id, code, name, manager_user_id").eq("org_id", orgId).order("code"),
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
  const share = (buId: string) => (totalRev > 0 && revByBu[buId] ? revByBu[buId] / totalRev : 0);

  // BH: only their own vertical (no platform).
  let scopeList: { name: string; share: number }[] = [{ name: "Edme Platform", share: 1 }];
  if (role === "bh") {
    const mine = (bus ?? []).find((b: any) => b.manager_user_id === user.id);
    scopeList = mine ? [{ name: (mine as any).name, share: share((mine as any).id) }] : scopeList;
  } else {
    for (const b of bus ?? []) scopeList.push({ name: (b as any).name, share: share((b as any).id) });
  }

  // Month window for MIS.
  const cur = fyMonthIndex(new Date());
  const scopeIdx = kind === "aop" ? ALL : scopeParam === "ftm" ? [cur] : scopeParam === "ytd" ? (cur > 0 ? Array.from({ length: cur }, (_, i) => i) : [0]) : ALL;

  const scaled = (ds: Dataset, idx: number[], f: number): Vals => computeHead(scaleLeaves(getHeadValues(ds, idx), f));

  const columnsFor = (f: number): HeadCol[] => {
    if (kind === "aop") {
      return aopColumns(
        { plan: scaled("aop_plan", ALL, f), basis: scaled("mis_actual", ALL, f), basisAop: scaled("mis_aop", ALL, f) },
        "FY 2027-28",
        "FY 2026-27"
      );
    }
    return misColumns({
      actual: scaled("mis_actual", scopeIdx, f),
      aop: scaled("mis_aop", scopeIdx, f),
      py: scaled("mis_py", scopeIdx, f),
      le: scaled("mis_le", ALL, f),
      aopFY: scaled("mis_aop", ALL, f),
    });
  };

  const colMeta: WbColumn[] = columnsFor(1).map((c) => ({ key: c.key, label: c.label }));

  // kinds grid (same across scopes) + per-scope values.
  const kinds: CellKindGrid = {};
  const scopes: ScopeData[] = scopeList.map((s) => {
    const cols = columnsFor(s.share);
    const values: Record<string, (number | null)[]> = {};
    cols.forEach((col) => {
      const kkey = col.key;
      if (!kinds[kkey]) kinds[kkey] = [];
      values[kkey] = HEAD_ROWS.map((row, i) => {
        const cell = headCell(col, row);
        if (!kinds[kkey][i]) kinds[kkey][i] = cell.kind;
        if (cell.num == null || cell.kind === "blank") return null;
        return cell.kind === "currency" ? cell.num / CR : cell.num;
      });
    });
    return { name: s.name, values };
  });

  const title = kind === "aop" ? "AOP P&L — Management" : "MIS P&L — Management";
  const scopeWord = kind === "aop" ? "FY2027-28 plan vs FY2026-27" : scopeParam === "ftm" ? "FTM" : scopeParam === "ytd" ? "YTD" : "Full Year";
  const wb = buildHeadWorkbook({ title, subtitle: `${scopeWord} · contribution-margin head structure`, columns: colMeta, kinds, scopes });

  const buf = await wb.xlsx.writeBuffer();
  const stamp = new Date().toISOString().slice(0, 10);
  const fname = `${kind === "aop" ? "AOP" : "MIS"}-PL-Head-${scopeWord.replace(/\s+/g, "")}-${stamp}.xlsx`;
  return new NextResponse(buf, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${fname}"`,
      "Cache-Control": "no-store",
    },
  });
}
