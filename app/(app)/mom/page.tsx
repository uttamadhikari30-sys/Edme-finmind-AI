import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import MoMTrackerClient from "@/components/mom/mom-tracker-client";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import { ownVertical } from "@/lib/own-vertical";
import NoVertical from "@/components/ui/no-vertical";
import { loadLines, type UnitYear, type YearMonth } from "@/lib/dashboard-year";
import { istDate } from "@/lib/dept-costs/timeline";
import { momTotals, type MomAccount } from "@/lib/mom";
import { scopeIds } from "@/lib/scope";
import { rowsOf } from "@/lib/supabase/rows";
import { loadTiers } from "@/lib/vpb/tiers";

export const dynamic = "force-dynamic";

export default async function MoMPLPage({ searchParams }: { searchParams?: { bu?: string; company?: string } }) {
  const user = await requireUser(), supabase = createClient();
  const { data: membership, error } = (await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (error) throw error;
  if (!membership) return null;
  const orgId = membership.org_id;

  const own = membership.role === "bh" ? await ownVertical(supabase, orgId, user.id) : null;
  if (membership.role === "bh" && !own) return <NoVertical />;

  const [unitsQ, companiesQ, accountsQ, book, tiers] = await Promise.all([
    supabase.from("business_units").select("id, code, name, company_id").eq("org_id", orgId).order("code"),
    supabase.from("companies").select("id, name, short_code, is_active, sort_order").eq("org_id", orgId).eq("is_active", true).order("sort_order"),
    supabase.from("chart_of_accounts").select("account_code, account_name, account_type").eq("org_id", orgId),
    loadLines(supabase, orgId, own?.id),
    loadTiers(supabase, orgId),
  ]);
  const verticals = rowsOf(unitsQ).filter((b) => !own || b.id === own.id), companies = rowsOf(companiesQ);

  // What the page shows: one vertical, the verticals of one company, or the whole company.
  const vertical = own ? verticals[0] : verticals.find((b) => b.id === searchParams?.bu);
  const company = companies.find((c) => c.id === (searchParams?.company ?? vertical?.company_id));
  const ids = scopeIds(verticals as any[], company?.id ?? "", vertical?.id ?? "");

  const { year, endedIds, current } = book, today = istDate(), none = () => year.map(() => 0);
  const months: YearMonth[] = year.map((p) => ({ label: p.period_label, state: endedIds.has(p.id) ? "done" : p.id === current?.id ? "running" : p.end_date < today ? "due" : "ahead" }));
  const at = new Map(year.map((p, i) => [p.id as string, i])), codes = new Map(rowsOf(accountsQ).map((a) => [`${a.account_type}|${a.account_name}`, a.account_code as string]));
  const accounts = new Map<string, MomAccount>(), units = new Map<string, UnitYear>();
  const add = (unit: string | null, c: { account_name: string; account_type: string }, period: string, v: number, side: "actual" | "aop") => {
    const i = at.get(period), revenue = c.account_type === "revenue";
    if (i === undefined || (!revenue && c.account_type !== "expense") || (ids && !ids.includes(unit ?? ""))) return;
    const k = `${c.account_type}|${c.account_name}`;
    if (!accounts.has(k)) accounts.set(k, { code: codes.get(k) ?? "", name: c.account_name, type: revenue ? "revenue" : "expense", actual: none(), aop: none() });
    accounts.get(k)![side][i] += v;
    if (!unit) return;
    if (!units.has(unit)) units.set(unit, { id: unit, rev: none(), exp: none(), planRev: none(), planExp: none() });
    units.get(unit)![side === "actual" ? (revenue ? "rev" : "exp") : revenue ? "planRev" : "planExp"][i] += v;
  };
  for (const r of book.ledger) {
    const net = (Number(r.credit_amount) || 0) - (Number(r.debit_amount) || 0);
    add(r.business_unit_id, r.chart_of_accounts, r.journal_entries.period_id, r.chart_of_accounts.account_type === "revenue" ? net : -net, "actual");
  }
  for (const r of book.plan) add(r.business_unit_id, r.chart_of_accounts, r.period_id, Number(r.amount) || 0, "aop");

  const list = [...accounts.values()].sort((a, b) => a.code.localeCompare(b.code) || a.name.localeCompare(b.name)), ytd = momTotals(list, months), lakh = (v: number) => +(v / 1e5).toFixed(1);
  return (
    <>
      <PageHeader title="Month on Month" subtitle={own ? "Monthly revenue and expense trends for your vertical" : "Monthly revenue and expense trends for the full year"} />
      <MoMTrackerClient
        months={months}
        accounts={list}
        units={[...units.values()]}
        tiers={tiers}
        bus={verticals}
        vertical={vertical?.id ?? ""}
        company={company?.id ?? ""}
        companies={companies}
        lockVertical={!!own}
      />

      <div className="mt-4">
        <AIInsightsCard
          page="mom"
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            scope: vertical?.name ?? company?.name ?? "company-wide",
            actual_months: ytd.months,
            ytd_revenue_lakh: lakh(ytd.revenue),
            ytd_expense_lakh: lakh(ytd.expense),
            ytd_ebitda_lakh: lakh(ytd.revenue - ytd.expense),
            ytd_revenue_aop_lakh: lakh(ytd.revAOP),
            ytd_margin_pct: ytd.revenue > 0 ? +(((ytd.revenue - ytd.expense) / ytd.revenue) * 100).toFixed(1) : 0,
            avg_monthly_revenue_lakh: ytd.months ? lakh(ytd.revenue / ytd.months) : 0,
          }}
        />
      </div>
    </>
  );
}
