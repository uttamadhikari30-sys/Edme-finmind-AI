import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import RuleBook from "@/components/rules/rule-book";
import { ruleBook } from "@/lib/rules";
import { loadMonthSplit } from "@/lib/aop/month-split";
import { planYear } from "@/lib/aop/plan-year";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { planYears } from "@/lib/pl/head-data";
import { rowsOf } from "@/lib/supabase/rows";
import { loadTiers } from "@/lib/vpb/tiers";

export const dynamic = "force-dynamic";

export default async function RuleEnginePage() {
  const user = await requireUser(), supabase = createClient();
  const { data: member, error: unread } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (unread) throw unread;
  if (!member) return null;
  const orgId = (member as any).org_id as string, role = ((member as any).role as string).toLowerCase(), finance = ["owner", "cfo", "finance"].includes(role);
  if (role === "bh") redirect("/dashboard");

  const { fy } = await planYear(supabase, orgId);
  const [cost, split, tiers, fixed, heads, shortfall, adjustments, aopDue, deptDue, products] = await Promise.all([
    loadCostConfig(supabase, orgId), loadMonthSplit(supabase, orgId, fy), loadTiers(supabase, orgId),
    supabase.from("allocation_rules").select("id").eq("org_id", orgId).neq("method", "driver").eq("is_active", true),
    supabase.from("cost_config").select("updated_at").eq("org_id", orgId).order("updated_at", { ascending: false }).limit(1),
    supabase.from("variance_rules").select("limit_pct, reply_days").eq("org_id", orgId).maybeSingle(),
    finance ? supabase.from("adjustment_entries").select("id", { count: "exact", head: true }).eq("org_id", orgId) : null,
    supabase.from("aop_cycles").select("due_on").eq("org_id", orgId).eq("fiscal_year", fy).eq("active", true).maybeSingle(),
    supabase.from("dept_cost_deadlines").select("submit_by").eq("org_id", orgId).eq("fiscal_year", fy).maybeSingle(),
    supabase.from("product_lines").select("code, name").eq("org_id", orgId).order("name"),
  ]);
  for (const q of [shortfall, adjustments, aopDue, deptDue]) if (q?.error) throw q.error;
  const rule = shortfall.data as any, limit = { limit: Number(rule?.limit_pct ?? 5), days: Number(rule?.reply_days ?? 5) };

  const groups = ruleBook({
    cost, tiers, split, fixed: rowsOf(fixed).length, heads: rowsOf<any>(heads)[0]?.updated_at ?? null, years: { now: planYears(cost).basis, next: fy }, shortfall: limit,
    adjustments: adjustments ? adjustments.count ?? 0 : null, due: { aop: (aopDue.data as any)?.due_on ?? null, departments: (deptDue.data as any)?.submit_by ?? null }, sheets: finance,
  });
  return <RuleBook groups={groups} products={rowsOf<{ code: string; name: string }>(products)} tiers={tiers} shortfall={limit} canSet={["owner", "cfo"].includes(role)} />;
}
