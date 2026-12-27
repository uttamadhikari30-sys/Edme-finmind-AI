import { readFileSync } from "fs";
import { join } from "path";
import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import india from "@svg-maps/india";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { buildPolicyFile, readPolicyFile, type Named, type PolicyLists, type PolicyOut } from "@/lib/policies/file";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bad = (error: string | string[], status = 400) => NextResponse.json({ errors: [error].flat() }, { status });

async function setting() {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { fail: bad("Your session has ended. Please sign in again.", 401) };
  const { data: member } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  const role = String((member as any)?.role ?? "").toLowerCase(), orgId = (member as any)?.org_id as string;
  if (!["owner", "cfo", "finance"].includes(role)) return { fail: bad("Finance, the CFO or the Owner imports the policy list.", 403) };
  const [u, p, b] = await Promise.all([
    supabase.from("business_units").select("id, code, name").eq("org_id", orgId).eq("is_active", true).order("code"),
    supabase.from("product_lines").select("id, code, name").eq("org_id", orgId).order("sort_order"),
    supabase.from("branches").select("id, code, name").eq("org_id", orgId).order("sort_order"),
  ]);
  if (u.error || p.error || b.error) return { fail: bad("The verticals, products and branches could not be read. Please try again.", 500) };
  const lists: PolicyLists = { units: (u.data as Named[]) ?? [], products: (p.data as Named[]) ?? [], branches: (b.data as Named[]) ?? [], states: (india as any).locations.map((l: any) => l.name as string).sort() };
  return { supabase, user, orgId, lists };
}

/** The Excel to fill in, with the policies imported so far. Sample policies are left out. */
export async function GET() {
  const s = await setting();
  if (s.fail) return s.fail;
  let have: PolicyOut[];
  try {
    have = (await fetchAll<any>((a, b) => s.supabase.from("policy_register")
      .select("id, policy_no, business_unit_id, product_line_id, insurer, inception_date, expiry_date, premium, brokerage_amt, business_type, renewal_status, renewal_probability, clients(name, industry, state, branch_id)")
      .eq("org_id", s.orgId).eq("is_sample", false).order("expiry_date", { ascending: true }).order("id", { ascending: true }).range(a, b)))
      .map((r) => ({ policy_no: r.policy_no, client: r.clients?.name ?? "", unit: r.business_unit_id, product: r.product_line_id, insurer: r.insurer, starts: r.inception_date, expires: r.expiry_date, premium: Number(r.premium) || undefined,
        brokerage: Number(r.brokerage_amt) || 0, type: r.business_type, status: r.renewal_status, chance: r.renewal_probability === null ? undefined : Number(r.renewal_probability), industry: r.clients?.industry, state: r.clients?.state, branch: r.clients?.branch_id }));
  } catch (e) { console.error("policy list download", e); return bad("The policy list could not be read. Please try again.", 500); }
  let logo: Buffer | undefined;
  try { logo = readFileSync(join(process.cwd(), "public", "edme-logo.png")); } catch { /* the file without the logo */ }
  const buf = await buildPolicyFile(s.lists, have, logo).xlsx.writeBuffer();
  return new NextResponse(buf, { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": 'attachment; filename="Policy-List.xlsx"', "Cache-Control": "no-store" } });
}

/** Reads the filled file. With save=1 it is saved; without, it is only checked. The
 *  database applies the same rules again and saves all of it or none (migration 025). */
export async function POST(req: NextRequest) {
  const s = await setting();
  if (s.fail) return s.fail;
  const form = await req.formData().catch(() => null), file = form?.get("file"), save = form?.get("save") === "1";
  if (!(file instanceof File)) return bad("Select the Excel file to upload.");
  if (file.size > 4_000_000) return bad("The file is larger than 4 MB. Split it into parts and import each one.");
  const read = await readPolicyFile(await file.arrayBuffer(), s.lists);
  if ("errors" in read) return bad(read.errors);
  const { data, error } = await s.supabase.rpc("fn_policies_import", { p_rows: read.rows, p_save: save, p_file: file.name.slice(0, 200) });
  if (error) {
    const ours = error.code === "P0001" || (error.code === "42501" && !/permission denied/i.test(error.message));
    if (!ours) console.error("policy import", error);
    return bad(ours ? error.message : "The policy list was not saved, and it is as it was. Please try again.", ours ? 409 : 500);
  }
  const out = data as any;
  if (out.incomplete) return bad(out.incomplete.map((g: any) => `Row ${g.n}: policy ${g.policy} is new, so it also needs the ${g.missing.join(", ").replace(/, ([^,]*)$/, " and $1")}.`));
  if (out.saved) {
    await s.supabase.from("ledger_uploads").insert({ org_id: s.orgId, filename: file.name.slice(0, 200), data_type: "policy_list", row_count: out.rows, status: "imported", uploaded_by: s.user.id });
    revalidatePath("/", "layout");
  }
  return NextResponse.json({ ok: true, ...out });
}
