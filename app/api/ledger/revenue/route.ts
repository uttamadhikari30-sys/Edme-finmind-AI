import { readFileSync } from "fs";
import { join } from "path";
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { dbMessage } from "@/lib/supabase/message";
import { logAudit } from "@/lib/audit";
import { fyFor } from "@/lib/dept-costs/model";
import { istDate } from "@/lib/dept-costs/timeline";
import { yearToDate } from "@/lib/periods";
import { buildRevenueFile, readRevenueFile, type RevMonth, type RevUnit } from "@/lib/ledger/revenue-file";
import { postRevenue, replacedBy, REVENUE_FILE } from "@/lib/ledger/post-revenue";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function setting() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { fail: bad("Your session has ended. Please sign in again.", 401) };
  const { data: member } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  const role = String((member as any)?.role ?? "").toLowerCase(), orgId = (member as any)?.org_id as string;
  if (!["owner", "cfo", "finance"].includes(role)) return { fail: bad("Finance, the CFO or the Owner loads actual revenue.", 403) };
  const [p, b] = await Promise.all([
    supabase.from("fiscal_periods").select("id, period_label, start_date, end_date, status").eq("org_id", orgId),
    supabase.from("business_units").select("id, code, name").eq("org_id", orgId).eq("is_active", true).order("code"),
  ]);
  if (p.error || b.error) return { fail: bad("The months and verticals could not be read. Try again.", 500) };
  const today = istDate();
  const months: RevMonth[] = yearToDate((p.data as any[]) ?? []).year.map((m) => ({ id: m.id, label: m.period_label, end: m.end_date, open: m.status !== "closed" && m.start_date <= today, closed: m.status === "closed" }));
  return { supabase, user, role, orgId, months, units: (b.data as RevUnit[]) ?? [], today };
}

/** The actual revenue loaded so far with this file, by vertical and month. */
async function loaded(supabase: ReturnType<typeof createClient>, orgId: string, months: RevMonth[]) {
  const have = new Map<string, number>();
  if (months.length) for (const l of await fetchAll<any>((a, b) => supabase.from("journal_entry_lines")
    .select("id, business_unit_id, debit_amount, credit_amount, chart_of_accounts!inner(account_type), journal_entries!inner(entry_number, period_id, org_id, status)")
    .eq("chart_of_accounts.account_type", "revenue").eq("journal_entries.org_id", orgId).eq("journal_entries.status", "posted").like("journal_entries.entry_number", `${REVENUE_FILE}%`)
    .in("journal_entries.period_id", months.map((m) => m.id)).order("id", { ascending: true }).range(a, b))) {
    const k = `${l.business_unit_id}|${l.journal_entries.period_id}`;
    have.set(k, (have.get(k) ?? 0) + Number(l.credit_amount) - Number(l.debit_amount));
  }
  return have;
}

/** The Excel to fill in, with the actual revenue loaded so far. */
export async function GET() {
  const s = await setting();
  if (s.fail) return s.fail;
  const have = await loaded(s.supabase, s.orgId, s.months);
  let logo: Buffer | undefined;
  try { logo = readFileSync(join(process.cwd(), "public", "edme-logo.png")); } catch { /* the file without the logo */ }
  const fy = fyFor(0), buf = await buildRevenueFile(s.units, s.months, fy, have, logo).xlsx.writeBuffer();
  return new NextResponse(buf, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="Actual-Revenue-${fy.replace(" ", "-")}.xlsx"`, "Cache-Control": "no-store" } });
}

/** Reads the filled file. With save=1 it is booked; without, it is only checked. */
export async function POST(req: NextRequest) {
  const s = await setting();
  if (s.fail) return s.fail;
  const form = await req.formData().catch(() => null), file = form?.get("file");
  if (!(file instanceof File)) return bad("Select the Excel file to upload.");
  if (file.size > 4_000_000) return bad("The file is larger than 4 MB.");
  const read = await readRevenueFile(await file.arrayBuffer(), s.units, s.months, s.months.some((m) => m.closed) ? await loaded(s.supabase, s.orgId, s.months) : undefined);
  if ("error" in read) return bad(read.error);
  try {
    const old = await replacedBy(s.supabase, s.orgId, read.months, s.months.filter((m) => !m.closed).map((m) => m.id));
    if (old.clash) return bad(`${old.clash} already has revenue from a SunSystem ledger upload. Leave that month empty in this file, so it is not counted twice.`);
    const sample = old.entries.filter((e) => !e.created_by).length, total = read.months.reduce((t, m) => t + m.total, 0);
    if (form!.get("save") !== "1") return NextResponse.json({ ok: true, total, sample, earlier: old.entries.length - sample, kept: old.kept, rest: s.months.filter((m) => old.rest.has(m.id)).map((m) => m.label), months: read.months.map((m) => ({ label: m.month.label, total: m.total, verticals: m.rows.length, blank: m.blank })) });

    const done = await postRevenue(s.supabase, { orgId: s.orgId, userId: s.user.id, today: s.today, months: read.months, replace: old.entries.map((e) => e.id) });
    const labels = read.months.map((m) => m.month.label);
    await s.supabase.from("ledger_uploads").insert({ org_id: s.orgId, filename: file.name.slice(0, 200), data_type: "actual_revenue", row_count: done.entries, status: "imported", uploaded_by: s.user.id });
    await logAudit(s.supabase, { orgId: s.orgId, user: s.user, role: s.role, action: "revenue.load", entity: "journal_entries", summary: `Loaded actual revenue for ${labels.join(", ")}`, metadata: { ...done, total, months: labels } });
    revalidatePath("/", "layout");
    return NextResponse.json({ ok: true, saved: true, total, months: labels, ...done });
  } catch (e) {
    console.error("revenue load", e);
    return bad(dbMessage(e as any, "The revenue was not saved, and the figures are as they were. Try again."), 500);
  }
}
