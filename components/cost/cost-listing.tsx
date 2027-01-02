import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { DEPT_COST_TITLE, fyFor } from "@/lib/dept-costs/model";
import { monthsInWords } from "@/lib/month-list";
import { loadPerformance } from "@/lib/performance";
import { kindOf } from "@/lib/pl/kinds";
import { isAdmin } from "@/lib/pl/month-cost";
import { rowsOf } from "@/lib/supabase/rows";
import PageHeader from "@/components/ui/page-header";
import CostListingClient from "@/components/cost/cost-listing-client";
import AIInsightsCard from "@/components/ai/ai-insights-card";

/** Administrative Expenses: every expense account of the ledger except payroll, this year to date, and what the
 *  Allocation Rules make of them. Payroll has a page of its own. */
export default async function CostListing({ title, subtitle, covers, advisor }: {
  title: string; subtitle: string;
  /** What the accounts are, under the tables. */ covers: string;
  advisor: { page: string; key: string; note: string };
}) {
  const user = await requireUser(), supabase = createClient();
  const { data: membership, error } = (await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (error) throw error;
  if (!membership) return null;
  const orgId = membership.org_id;

  const [perf, accountsQ, unitsQ, rulesQ, targetsQ, headsQ] = await Promise.all([
    loadPerformance(supabase, orgId),
    supabase.from("chart_of_accounts").select("id, account_code, account_name, account_type, cost_category, is_active").eq("org_id", orgId).order("account_code"),
    supabase.from("business_units").select("id, code, name").eq("org_id", orgId).eq("is_active", true).order("code"),
    // Pools shared out by a cost driver are on the Allocation Rules page.
    supabase.from("allocation_rules").select("id, name, source_account, method, is_active, priority").eq("org_id", orgId).eq("purpose", "mis").eq("is_active", true).neq("method", "driver").order("priority"),
    supabase.from("allocation_rule_targets").select("id, rule_id, business_unit_id, weight"),
    supabase.from("allocation_drivers").select("business_unit_id, value").eq("org_id", orgId).eq("fiscal_year", fyFor(0)).eq("driver", "headcount"),
  ]);
  const units = rowsOf(unitsQ), rules = rowsOf(rulesQ);
  const accounts = rowsOf(accountsQ).filter((a) => a.account_type === "expense" && !["pay", "fees"].includes(kindOf(a.account_name, "expense")!)).map((a) => ({ ...a, spend: perf.ledger.booked[a.account_code] ?? 0 }));

  const frozen = perf.frozen.find((k) => !k.pay)!;
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} />
      {frozen.months.length > 0 && accounts.some(isAdmin) && (
        <p className="mb-4 text-[13px] text-ink-muted">
          These are the accounts of the ledger. For {monthsInWords(frozen.months)} the P&amp;L takes non payroll cost from{" "}
          <Link href="/department-costs" className="font-semibold text-navy hover:underline">{DEPT_COST_TITLE}</Link>, as frozen by Finance.
        </p>
      )}
      <CostListingClient
        title={title}
        subtitle={covers}
        period={perf.label}
        waiting={perf.waiting}
        role={membership.role}
        accounts={accounts}
        bus={units}
        rules={rules}
        targets={rowsOf(targetsQ)}
        revenue={Object.fromEntries(units.map((u) => [u.id, perf.of(u.id).revenue]))}
        headCount={Object.fromEntries(rowsOf(headsQ).map((r) => [r.business_unit_id, Number(r.value) || 0]))}
      />
      <div className="mt-4">
        <AIInsightsCard
          page={advisor.page}
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            period: perf.label,
            [`${advisor.key}_accounts`]: accounts.length,
            [`total_${advisor.key}_inr`]: accounts.reduce((t, a) => t + a.spend, 0),
            revenue_inr: perf.company.revenue,
            rule_count: rules.length,
            note: advisor.note,
          }}
        />
      </div>
    </>
  );
}
