import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";
import { keyOf, MAX_ROWS, problem, readDebtors, statusOf, tidy, type Entry, type Recorded } from "@/lib/debtors";
import { readDate } from "@/lib/policies/file";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { dbMessage } from "@/lib/supabase/message";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const no = (error: string, status = 400, details?: string[]) => NextResponse.json({ error, details }, { status });

/**
 * POST /api/finance/save-dp
 * Body: { op: "save" | "delete", item: {...} } or { op: "import", rows: [...] }
 *
 * Add, update, delete or upload debtors and payables. Owner, CFO and Finance only. An
 * invoice of a party is one entry: an upload updates it (lib/debtors.ts).
 */
export async function POST(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return no("Your session has ended. Please sign in again.", 401);

  const { data: member } = await supabase
    .from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (!member) return no("Your account is not linked to an organisation.", 403);
  const orgId = (member as any).org_id as string;
  const role = ((member as any).role as string)?.toLowerCase();
  if (!["owner", "cfo", "finance"].includes(role)) return no("Debtors & Payables are managed by Finance.", 403);

  const body = (await req.json().catch(() => null)) as { op?: string; item?: any; rows?: any } | null;
  if (!body) return no("The request could not be read. Please try again.");
  const op = body.op ?? "save", it = body.item ?? {};
  const recorded = async (): Promise<Recorded[]> =>
    (await fetchAll<any>((a, b) => supabase.from("debtor_payable").select("id, kind, party, team, invoice_no, invoice_date, due_date, amount, collected, notes").eq("org_id", orgId).order("id").range(a, b)))
      .map((r) => ({ ...r, amount: Number(r.amount) || 0, collected: Number(r.collected) || 0 }));

  if (op === "delete") {
    if (!it.id) return no("Select the entry to delete.");
    const { data: gone, error } = await supabase.from("debtor_payable").delete().eq("org_id", orgId).eq("id", it.id).select("id, kind, party, invoice_no");
    if (error || !gone?.length) return no(dbMessage(error ?? {}, "The entry was not deleted. It may already have been removed."), 409);
    const was = gone[0] as any;
    await logAudit(supabase, {
      orgId, user, role,
      action: "dp.delete",
      entity: "debtor_payable",
      summary: `Deleted a ${was.kind}: ${was.party}${was.invoice_no ? `, invoice ${was.invoice_no}` : ""}`,
      metadata: was,
    });
    return NextResponse.json({ ok: true });
  }

  let have: Recorded[];
  try { have = await recorded(); } catch (e: any) { return no(dbMessage(e, "The recorded entries could not be read, so nothing was changed. Please try again."), 500); }

  if (op === "import") {
    const rows = body.rows;
    if (!Array.isArray(rows) || !rows.length || rows.some((r) => !r || typeof r !== "object")) return no("The file does not contain any entries.");
    if (rows.length > MAX_ROWS) return no(`A file can hold up to ${MAX_ROWS.toLocaleString("en-IN")} rows. Split it into parts and upload each one.`);
    const list = readDebtors(rows, have);
    if ("errors" in list) return no("Nothing was imported. Correct these points and upload the file again.", 400, list.errors);
    const write = [...list.add.map((e) => ({ ...e, id: randomUUID() as string })), ...list.update], now = new Date().toISOString();
    let done = 0, failed: string | null = null;
    for (let i = 0; i < write.length && !failed; i += 500) {
      const part = write.slice(i, i + 500).map((e) => ({ ...e, org_id: orgId, status: statusOf(e), updated_at: now }));
      const { data, error } = await supabase.from("debtor_payable").upsert(part, { onConflict: "id" }).select("id");
      done += data?.length ?? 0;
      if (error || data?.length !== part.length) failed = dbMessage(error ?? {}, `${done ? `Only ${done} of ${write.length} entries were saved` : "Nothing was imported"}. Please upload the file again: an entry already saved is not added twice.`);
    }
    if (done) await logAudit(supabase, {
      orgId, user, role,
      action: "dp.import",
      entity: "debtor_payable",
      summary: failed ? `Uploaded debtors and payables: ${done} of ${write.length} saved` : `Uploaded debtors and payables: ${list.add.length} added, ${list.update.length} updated`,
      metadata: { added: list.add.length, updated: list.update.length, unchanged: list.same, saved: done },
    });
    return failed ? no(failed, 409) : NextResponse.json({ ok: true, added: list.add.length, updated: list.update.length, same: list.same });
  }

  const entry: Entry = {
    kind: it.kind === "payable" ? "payable" : "debtor",
    party: tidy(it.party),
    team: ["corporate", "ri", "other"].includes(it.team) ? it.team : "corporate",
    invoice_no: tidy(it.invoice_no) || null,
    invoice_date: it.invoice_date ? readDate(it.invoice_date) : null,
    due_date: it.due_date ? readDate(it.due_date) : null,
    amount: Number(it.amount) || 0,
    collected: Number(it.collected) || 0,
    notes: tidy(it.notes) || null,
  };
  const why = (it.invoice_date && !entry.invoice_date) || (it.due_date && !entry.due_date) ? "enter the dates as day, month and year." : problem(entry);
  if (why) return no(why[0].toUpperCase() + why.slice(1));
  const key = keyOf(entry);
  if (key && have.some((h) => h.id !== it.id && keyOf(h) === key)) return no(`Invoice ${entry.invoice_no} of ${entry.party} is already recorded. Edit that entry instead.`, 409);

  const status = statusOf(entry), row = { ...entry, org_id: orgId, status, updated_at: new Date().toISOString() };
  const { data: saved, error } = it.id
    ? await supabase.from("debtor_payable").update(row).eq("org_id", orgId).eq("id", it.id).select("id")
    : await supabase.from("debtor_payable").insert(row).select("id");
  if (error || !saved?.length) return no(dbMessage(error ?? {}, "The entry was not saved. Reload the page and try again."), 409);
  const id = (saved[0] as any).id as string;
  await logAudit(supabase, {
    orgId, user, role,
    action: it.id ? "dp.update" : "dp.create",
    entity: "debtor_payable",
    summary: `${it.id ? "Updated" : "Added"} ${entry.kind} ${entry.party} (${status})`,
    metadata: { id, kind: entry.kind, party: entry.party, amount: entry.amount, collected: entry.collected, status },
  });
  return NextResponse.json({ ok: true, id });
}
