import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { misBegun } from "@/lib/allocation/server";
import { logAudit } from "@/lib/audit";
import { FEES_CODE, FEES_LEAF } from "@/lib/pl/fees";
import { FEES, kindOf } from "@/lib/pl/kinds";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const no = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * POST /api/rules/fees
 * Body: { rate }  (percent of the revenue of Retail; null takes the rule away)
 * One rate for MIS Actual, the Latest Estimate and the AOP. Until the year of the Rule Engine begins it is that of the
 * present year as well; from then on the years before keep the last one they had.
 */
export async function POST(req: NextRequest) {
  const supabase = createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) return no("Your session has ended. Please sign in again.", 401);
  const { data: member } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (!member) return no("Your account is not linked to an organisation.", 403);
  const orgId = (member as any).org_id as string, role = ((member as any).role as string).toLowerCase();
  if (!["owner", "cfo", "finance"].includes(role)) return no("Only Finance, the CFO or the Owner can set the distribution fees.", 403);

  const body = (await req.json().catch(() => ({}))) as { rate?: unknown }, rate = body.rate === null ? null : typeof body.rate === "number" ? Math.round(body.rate * 100) / 100 : NaN;
  if (rate !== null && !(rate > 0 && rate <= 100)) return no("Enter a percentage above 0 and up to 100.", 400);

  const profiles = misBegun() ? ["plan"] : ["actual", "plan"], failed = (what: string, message: string) => { console.error(what, message); return no("The distribution fees were not saved. Please try again.", 500); };
  if (rate === null) {
    const { error } = await supabase.from("cost_config").delete().eq("org_id", orgId).eq("leaf_code", FEES_LEAF).in("profile", profiles);
    if (error) return failed("fees.remove", error.message);
  } else {
    // The fees need an account, for what is posted and for the AOP in MIS.
    const accounts = await supabase.from("chart_of_accounts").select("account_code, account_name, account_type").eq("org_id", orgId);
    if (accounts.error) return failed("fees.accounts", accounts.error.message);
    const list = accounts.data as { account_code: string; account_name: string; account_type: string }[];
    if (!list.some((a) => kindOf(a.account_name, a.account_type) === "fees")) {
      const taken = new Set(list.map((a) => a.account_code));
      let code = Number(FEES_CODE);
      while (taken.has(String(code))) code++;
      const { error } = await supabase.from("chart_of_accounts").insert({ org_id: orgId, account_code: String(code), account_name: FEES, account_type: "expense" });
      if (error) return failed("fees.account", error.message);
    }
    const { error } = await supabase.from("cost_config").upsert(profiles.map((profile) => ({ org_id: orgId, profile, leaf_code: FEES_LEAF, pct_of_rev: rate, updated_by: user.id, updated_at: new Date().toISOString() })), { onConflict: "org_id,profile,leaf_code" });
    if (error) return failed("fees.save", error.message);
  }

  await logAudit(supabase, { orgId, user, role, action: "rules.fees", entity: "cost_config", summary: rate === null ? "Took away the rate of distribution fees" : `Set distribution fees to ${rate}% of the revenue of Retail`, metadata: { rate } });
  revalidatePath("/", "layout"); // every P&L depends on this
  return NextResponse.json({ ok: true, rate });
}
