import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import RuleBook from "@/components/rules/rule-book";
import { ruleBook } from "@/lib/rules";
import { loadMonthSplit } from "@/lib/aop/month-split";
import { planYear } from "@/lib/aop/plan-year";
import { monthsLabel } from "@/lib/pl/head-data";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { FEES_LEAF, loadFees } from "@/lib/pl/fees";
import { unitLabel } from "@/lib/scope";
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
  const [cost, split, tiers, heads, shortfall, adjustments, aopDue, deptDue, products, fees, units] = await Promise.all([
    loadCostConfig(supabase, orgId), loadMonthSplit(supabase, orgId, fy), loadTiers(supabase, orgId),
    supabase.from("cost_config").select("updated_at").eq("org_id", orgId).eq("profile", "plan").neq("leaf_code", FEES_LEAF).order("updated_at", { ascending: false }).limit(1),
    supabase.from("variance_rules").select("limit_pct, reply_days").eq("org_id", orgId).maybeSingle(),
    finance ? supabase.from("adjustment_entries").select("id", { count: "exact", head: true }).eq("org_id", orgId) : null,
    supabase.from("aop_cycles").select("due_on").eq("org_id", orgId).eq("fiscal_year", fy).eq("active", true).maybeSingle(),
    supabase.from("dept_cost_deadlines").select("submit_by").eq("org_id", orgId).eq("fiscal_year", fy).maybeSingle(),
    supabase.from("product_lines").select("code, name").eq("org_id", orgId).order("name"),
    loadFees(supabase, orgId),
    supabase.from("business_units").select("id, code, name").eq("org_id", orgId).eq("is_active", true).order("code"),
  ]);
  for (const q of [shortfall, adjustments, aopDue, deptDue]) if (q?.error) throw q.error;
  const rule = shortfall.data as any, limit = { limit: Number(rule?.limit_pct ?? 5), days: Number(rule?.reply_days ?? 5) };

  // Retail's own revenue to date, to show what a rate comes to.
  const retail = rowsOf<{ id: string; code: string; name: string }>(units).filter((u) => fees.units.has(u.id)), to = Array.from({ length: cost.books?.done ?? 0 }, (_, i) => i), rate = fees.rate(fy);
  const revenue = (cost.books?.units ?? []).filter((u) => u.id && fees.units.has(u.id)).reduce((t, u) => t + to.reduce((s, m) => s + u.actual.sales[m] + u.actual.consult[m], 0), 0);

  const groups = ruleBook({
    fees: { rate, units: retail.map(unitLabel) },
    cost, tiers, split, heads: rowsOf<any>(heads)[0]?.updated_at ?? null, year: fy, shortfall: limit,
    adjustments: adjustments ? adjustments.count ?? 0 : null, due: { aop: (aopDue.data as any)?.due_on ?? null, departments: (deptDue.data as any)?.submit_by ?? null }, sheets: finance,
  });
  return <RuleBook groups={groups} products={rowsOf<{ code: string; name: string }>(products)} tiers={tiers} shortfall={limit} canSet={["owner", "cfo"].includes(role)}
    fees={{ rate, revenue, period: to.length ? monthsLabel(cost, to) : "", retail: retail.map(unitLabel).join(", ") }} canSetFees={finance} />;
}
