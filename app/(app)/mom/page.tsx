import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import MoMTrackerClient from "@/components/mom/mom-tracker-client";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import { myVerticals } from "@/lib/own-vertical";
import NoVertical from "@/components/ui/no-vertical";
import { loadLines, type UnitYear, type YearMonth } from "@/lib/dashboard-year";
import { istDate } from "@/lib/dept-costs/timeline";
import { momTotals, type MomAccount } from "@/lib/mom";
import { monthIndex } from "@/lib/month-list";
import { BUCKETS, BUCKET_LABEL } from "@/lib/pl/cost-control";
import { accountName, costIn, FROZEN_KINDS, frozenNote } from "@/lib/pl/month-cost";
import { groupAt, totalName } from "@/lib/groups";
import { loadStructureFor } from "@/lib/groups-load";
import { scopeIds, unitLabel } from "@/lib/scope";
import { isOf, rowsOf } from "@/lib/supabase/rows";
import { loadTiers } from "@/lib/vpb/tiers";

export const dynamic = "force-dynamic";

export default async function MoMPLPage({ searchParams }: { searchParams?: { bu?: string; company?: string } }) {
  const user = await requireUser(), supabase = createClient();
  const { data: membership, error } = (await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (error) throw error;
  if (!membership) return null;
  const orgId = membership.org_id;

  const mine = membership.role === "bh" ? await myVerticals(supabase, orgId, user.id) : null, locked = !!mine?.one;
  if (mine && !mine.ids.length) return <NoVertical />;

  const asked = !locked && searchParams?.bu?.startsWith("g:") ? searchParams.bu : "";
  const [unitsQ, companiesQ, accountsQ, book, tiers, structure] = await Promise.all([
    supabase.from("business_units").select("id, code, name, company_id").eq("org_id", orgId).order("code"),
    supabase.from("companies").select("id, name, short_code, is_active, sort_order").eq("org_id", orgId).eq("is_active", true).order("sort_order"),
    supabase.from("chart_of_accounts").select("account_code, account_name, account_type").eq("org_id", orgId),
    loadLines(supabase, orgId, mine?.only),
    loadTiers(supabase, orgId),
    asked || mine ? loadStructureFor(supabase, orgId, mine) : undefined,
  ]);
  // A Managing Director's verticals are not chosen by company.
  const verticals = rowsOf(unitsQ).filter((b) => isOf(mine?.only, b.id)), companies = mine && !locked ? [] : rowsOf(companiesQ);

  // What the page shows: one vertical, a group of them, the verticals of one company, or the whole company.
  const vertical = locked ? verticals[0] : verticals.find((b) => b.id === searchParams?.bu);
  const company = companies.find((c) => c.id === (searchParams?.company ?? vertical?.company_id));
  const group = groupAt(structure?.groupings ?? [], asked), ids = scopeIds(verticals as any[], company?.id ?? "", group ? asked : vertical?.id ?? "", structure?.groupings);

  const { year, endedIds, current, frozen, payroll, grouped } = book, today = istDate(), none = () => year.map(() => 0);
  const months: YearMonth[] = year.map((p) => ({ label: p.period_label, state: endedIds.has(p.id) ? "done" : p.id === current?.id ? "running" : p.end_date < today ? "due" : "ahead" }));
  const at = new Map(year.map((p, i) => [p.id as string, i])), codes = new Map<string, string>();
  for (const a of rowsOf(accountsQ).sort((x, y) => y.account_code.localeCompare(x.account_code))) codes.set(`${a.account_type}|${accountName(a, grouped)}`, a.account_code);
  const accounts = new Map<string, MomAccount>(), units = new Map<string, UnitYear>();
  const add = (unit: string | null, c: { account_name: string; account_type: string }, period: string, v: number, side: "actual" | "aop") => {
    const i = at.get(period), revenue = c.account_type === "revenue";
    if (i === undefined || (!revenue && c.account_type !== "expense") || (ids && !ids.includes(unit ?? ""))) return;
    const name = accountName(c, grouped), k = `${c.account_type}|${name}`;
    if (!accounts.has(k)) accounts.set(k, { code: codes.get(k) ?? "", name, type: revenue ? "revenue" : "expense", actual: none(), aop: none() });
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
  const entered = book.cost.filter((c) => c.frozen && (!ids || ids.includes(c.unit ?? "")));
  for (const { name, pay } of FROZEN_KINDS) {
    const line = accounts.get(`expense|${name}`), at = pay ? payroll : frozen;
    if (line && at.length) line.parts = BUCKETS.map((b) => ({ name: BUCKET_LABEL[b], actual: year.map((p) => (at.includes(p) ? costIn(p, entered, pay).reduce((t, c) => t + c[b], 0) : null)) }));
  }

  const list = [...accounts.values()].sort((a, b) => a.code.localeCompare(b.code) || a.name.localeCompare(b.name)), ytd = momTotals(list, months), lakh = (v: number) => +(v / 1e5).toFixed(1);
  return (
    <>
      <PageHeader title="Month on Month" subtitle={mine ? `Monthly revenue and expense trends for ${mine.your}` : "Monthly revenue and expense trends for the full year"} />
      <MoMTrackerClient
        months={months}
        accounts={list}
        note={frozenNote({ fy: book.fy, frozen: frozen.map((p) => monthIndex(p.start_date)), payroll: payroll.map((p) => monthIndex(p.start_date)), done: endedIds.size })}
        units={[...units.values()]}
        tiers={tiers}
        bus={verticals}
        vertical={group ? asked : vertical?.id ?? ""}
        company={company?.id ?? ""}
        companies={companies}
        lockVertical={locked}
      />

      <div className="mt-4">
        <AIInsightsCard
          page="mom"
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            scope: group?.name ?? (vertical && unitLabel(vertical)) ?? company?.name ?? totalName(structure) ?? "company-wide",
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
