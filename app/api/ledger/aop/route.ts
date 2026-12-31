import { readFileSync } from "fs";
import { join } from "path";
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { dbMessage } from "@/lib/supabase/message";
import { aopLines } from "@/lib/dashboard-year";
import { monthIndex } from "@/lib/aop/phasing";
import { buildAopFile, readAopFile, type AopAccount, type AopFileLine, type AopUnit } from "@/lib/ledger/aop-file";
import { fyFor } from "@/lib/dept-costs/model";
import { dayLabel, istDate } from "@/lib/dept-costs/timeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

async function setting() {
  const supabase = createClient(), fy = fyFor(0);
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { fail: bad("Your session has ended. Please sign in again.", 401) };
  const { data: member } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  const role = String((member as any)?.role ?? "").toLowerCase(), orgId = (member as any)?.org_id as string;
  if (!["owner", "cfo", "finance"].includes(role)) return { fail: bad("Finance, the CFO or the Owner loads the AOP.", 403) };
  const [u, a, b] = await Promise.all([
    supabase.from("business_units").select("id, code, name").eq("org_id", orgId).eq("is_active", true).order("code"),
    supabase.from("chart_of_accounts").select("account_code, account_name, account_type").eq("org_id", orgId).in("account_type", ["revenue", "expense"]).order("account_code"),
    supabase.from("budgets").select("id, source, loaded_at").eq("org_id", orgId).eq("fiscal_year", fy).order("created_at", { ascending: false }).limit(1),
  ]);
  if (u.error || a.error || b.error) return { fail: bad("The verticals and accounts could not be read. Please try again.", 500) };
  const accounts = ((a.data as any[]) ?? []).map((x): AopAccount => ({ code: x.account_code, name: x.account_name, type: x.account_type }));
  return { supabase, user, orgId, fy, units: (u.data as AopUnit[]) ?? [], accounts, now: (b.data as any[])?.[0] as { id: string; source?: string | null; loaded_at?: string | null } | undefined };
}

/** The Excel to fill in, with what was loaded before. Sample figures are left out. */
export async function GET() {
  const s = await setting();
  if (s.fail) return s.fail;
  const have = new Map<string, AopFileLine>();
  if (s.now?.source) for (const r of await aopLines(s.supabase, s.now.id)) {
    const k = `${r.business_unit_id}|${r.chart_of_accounts.account_code}`, l = have.get(k) ?? { unit: r.business_unit_id, account: r.chart_of_accounts.account_code, m: Array(12).fill(0) };
    l.m[monthIndex(r.fiscal_periods.start_date)] += Number(r.amount) || 0;
    have.set(k, l);
  }
  let logo: Buffer | undefined;
  try { logo = readFileSync(join(process.cwd(), "public", "edme-logo.png")); } catch { /* the file without the logo */ }
  const buf = await buildAopFile(s.fy, s.units, s.accounts, [...have.values()], logo).xlsx.writeBuffer();
  return new NextResponse(buf, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="AOP-by-Month-${s.fy.replace(" ", "-")}.xlsx"`, "Cache-Control": "no-store" } });
}

/** Reads the filled file. With save=1 it becomes this year's AOP; without, it is only checked. */
export async function POST(req: NextRequest) {
  const s = await setting();
  if (s.fail) return s.fail;
  const form = await req.formData().catch(() => null), file = form?.get("file");
  if (!(file instanceof File)) return bad("Select the Excel file to upload.");
  if (file.size > 4_000_000) return bad("The file is larger than 4 MB.");
  if (s.now?.source === "aop") return bad(`The ${s.fy} AOP was approved in this system. Reopen it in Board Review to change it.`, 409);
  const read = await readAopFile(await file.arrayBuffer(), s.fy, s.units, s.accounts);
  if ("error" in read) return bad(read.error);
  const { lines, ...seen } = read, before = !s.now ? "none" : s.now.source === "file" ? dayLabel(istDate(s.now.loaded_at ?? new Date())) : "sample";
  if (form!.get("save") !== "1") return NextResponse.json({ ok: true, ...seen, before });

  const { error } = await s.supabase.rpc("fn_aop_load", { p_fy: s.fy, p_lines: lines });
  if (error) return bad(dbMessage(error, "The AOP was not saved, and the figures are as they were. Please try again."), 409);
  await s.supabase.from("ledger_uploads").insert({ org_id: s.orgId, filename: file.name.slice(0, 200), data_type: "aop_file", row_count: lines.length, status: "imported", uploaded_by: s.user.id });
  revalidatePath("/", "layout");
  return NextResponse.json({ ok: true, saved: true, fy: s.fy });
}
