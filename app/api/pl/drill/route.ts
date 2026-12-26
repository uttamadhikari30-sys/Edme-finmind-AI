import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/pl/drill?accountId=<uuid>&periods=<id,id,...>&bu=<uuid?>&type=revenue|expense
 *
 * Returns the posted journal-entry lines that make up a single P&L cell, so a
 * user can click any account in the P&L and see the transactions behind it
 * (drill-to-transaction / audit-to-source). Org-scoped to the caller.
 */
export async function GET(req: NextRequest) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });

  const { data: membership } = await supabase
    .from("org_members")
    .select("org_id")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();
  if (!membership) return NextResponse.json({ error: "Your account is not linked to an organisation." }, { status: 403 });
  const orgId = (membership as any).org_id as string;

  const accountId = req.nextUrl.searchParams.get("accountId");
  const periods = (req.nextUrl.searchParams.get("periods") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const bu = req.nextUrl.searchParams.get("bu") || null;
  const type = req.nextUrl.searchParams.get("type") === "revenue" ? "revenue" : "expense";

  if (!accountId) return NextResponse.json({ error: "Select an account." }, { status: 400 });
  if (periods.length === 0) return NextResponse.json({ lines: [], total: 0 });

  const rows = await fetchAll((from, to) => {
    let q = supabase
      .from("journal_entry_lines")
      .select(
        `id, debit_amount, credit_amount, description, business_unit_id,
         journal_entries!inner(entry_number, entry_date, description, status, org_id, period_id),
         business_units(code, name)`
      )
      .eq("account_id", accountId)
      .eq("journal_entries.status", "posted")
      .eq("journal_entries.org_id", orgId)
      .in("journal_entries.period_id", periods);
    if (bu) q = q.eq("business_unit_id", bu);
    return q.order("id", { ascending: true }).range(from, to);
  });

  const lines = (rows ?? []).map((r: any) => {
    const dr = Number(r.debit_amount) || 0;
    const cr = Number(r.credit_amount) || 0;
    // Signed P&L contribution: revenue = credit−debit, expense = debit−credit.
    const amount = type === "revenue" ? cr - dr : dr - cr;
    return {
      id: r.id,
      entry_number: r.journal_entries?.entry_number ?? "—",
      entry_date: r.journal_entries?.entry_date ?? null,
      narration: r.description || r.journal_entries?.description || "—",
      bu: r.business_units ? `${r.business_units.code} · ${r.business_units.name}` : "—",
      debit: dr,
      credit: cr,
      amount,
    };
  });

  // Most recent first for readability.
  lines.sort((a, b) => (b.entry_date ?? "").localeCompare(a.entry_date ?? ""));
  const total = lines.reduce((s, l) => s + l.amount, 0);

  return NextResponse.json({ lines, total, count: lines.length });
}
