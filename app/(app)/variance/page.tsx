import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import PageHeader from "@/components/ui/page-header";
import EmptyState from "@/components/ui/empty-state";
import { formatPct } from "@/lib/utils";
import Money from "@/components/ui/money";
import PeriodSelector from "@/components/ui/period-selector";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import { begun, monthChoices, yearOf } from "@/lib/month-list";
import { loadMonths } from "@/lib/periods";
import { ADMIN_COST, costIn, isAdmin, loadMonthCost } from "@/lib/pl/month-cost";
import { rowsOf } from "@/lib/supabase/rows";

export const dynamic = "force-dynamic";

export default async function VariancePage({
  searchParams,
}: {
  searchParams: { period?: string };
}) {
  const user = await requireUser();
  const supabase = createClient();
  const { data: membership, error } = await supabase
    .from("org_members")
    .select("org_id")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  if (!membership) return null;
  const orgId = membership.org_id;

  const [periodsQ, budgetsQ, { year, ended, endedIds }] = await Promise.all([
    supabase.from("fiscal_periods").select("id, period_label, start_date, end_date").eq("org_id", orgId),
    supabase.from("budgets").select("id, fiscal_year").eq("org_id", orgId).order("created_at", { ascending: false }),
    loadMonths(supabase, orgId),
  ]);
  // Opens on the latest posted month: until this year has one, on the last month of the year before.
  // A month is compared with the AOP of its own year.
  const months = begun(monthChoices(rowsOf(periodsQ))), budgets = rowsOf(budgetsQ), budgetOf = (p: { start_date: string }) => budgets.find((b) => b.fiscal_year === yearOf(p.start_date));
  const latest = months.find((p) => p.id === ended.at(-1)?.id) ?? months.filter((p) => year[0] && p.start_date < year[0].start_date && budgetOf(p)).at(-1);
  const month = months.find((p) => p.id === searchParams.period) ?? latest ?? months.at(-1), fy = month ? yearOf(month.start_date) : "", budget = month && budgetOf(month);

  if (!month || !budget) {
    return (
      <>
        <PageHeader title="Variance" subtitle="Actual against AOP by account" right={month && <PeriodSelector periods={months} active={month.id} basePath="/variance" />} />
        <Card>
          <CardBody>
            <EmptyState
              title={month ? `No AOP is available for ${fy}` : "No month has begun yet"}
              body="This report compares actual figures with the AOP once an AOP has been approved for the year."
            />
          </CardBody>
        </Card>
      </>
    );
  }

  const open = year.some((p) => p.id === month.id) && !endedIds.has(month.id); // of this year, and not posted yet
  const [posted, cost] = await Promise.all([supabase.rpc("fn_variance_analysis", { p_org_id: orgId, p_period_id: month.id, p_budget_id: budget.id }), loadMonthCost(supabase)]);
  const rows = asFrozen(byAccount(rowsOf(posted)), costIn(month, cost).filter((c) => c.frozen).map((c) => c.direct + c.mid + c.support));
  const revenue = rows.filter((r) => r.account_type === "revenue");
  const expense = rows.filter((r) => r.account_type === "expense");

  const totals = {
    actualRev: sum(revenue, "actual"),
    budgetRev: sum(revenue, "budget"),
    actualExp: sum(expense, "actual"),
    budgetExp: sum(expense, "budget"),
  };
  const totalsVarRev = totals.actualRev - totals.budgetRev;
  const totalsVarExp = totals.actualExp - totals.budgetExp;
  const netActual = totals.actualRev - totals.actualExp;
  const netBudget = totals.budgetRev - totals.budgetExp;

  return (
    <>
      <PageHeader
        title="Variance"
        subtitle="Actual against AOP. A positive variance is favourable for revenue and adverse for expense."
        right={<PeriodSelector periods={months} active={month.id} basePath="/variance" />}
      />
      {open && <p className="mb-4 rounded-lg border border-[var(--border)] bg-card px-4 py-2.5 text-[13px] text-ink-muted">{month.period_label} is not complete: its books are still being posted, and its AOP is for the full month.</p>}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 mb-5">
        <KpiTile label="Revenue Actual vs AOP" actual={totals.actualRev} budget={totals.budgetRev} positiveIsGood />
        <KpiTile label="Expense Actual vs AOP" actual={totals.actualExp} budget={totals.budgetExp} positiveIsGood={false} />
        <KpiTile label="EBITDA Actual vs AOP" actual={netActual} budget={netBudget} positiveIsGood />
      </div>

      <Card>
        <CardHeader title="Revenue, Actual vs AOP" tag={{ label: <Money v={totalsVarRev} plus />, tone: totalsVarRev >= 0 ? "green" : "red" }} />
        <CardBody className="p-0">
          <VarianceTable rows={revenue} positiveIsGood />
        </CardBody>
      </Card>

      <Card className="mt-4">
        <CardHeader title="Expense, Actual vs AOP" tag={{ label: <Money v={totalsVarExp} plus />, tone: totalsVarExp <= 0 ? "green" : "red" }} />
        <CardBody className="p-0">
          <VarianceTable rows={expense} positiveIsGood={false} />
        </CardBody>
      </Card>

      <div className="mt-4">
        <AIInsightsCard
          page="variance"
          density="wide"
          context={{
            org: "Edme Insurance Brokers Limited",
            period: `${month.period_label}${open ? ", not complete" : ""}`,
            revenue_actual_lakh: +(totals.actualRev / 1e5).toFixed(1),
            revenue_aop_lakh: +(totals.budgetRev / 1e5).toFixed(1),
            revenue_variance_lakh: +(totalsVarRev / 1e5).toFixed(1),
            expense_actual_lakh: +(totals.actualExp / 1e5).toFixed(1),
            expense_aop_lakh: +(totals.budgetExp / 1e5).toFixed(1),
            expense_variance_lakh: +(totalsVarExp / 1e5).toFixed(1),
            ebitda_actual_lakh: +(netActual / 1e5).toFixed(1),
            ebitda_aop_lakh: +(netBudget / 1e5).toFixed(1),
            top_adverse_revenue: revenue
              .map((r: any) => ({ name: r.account_name, v: Number(r.actual) - Number(r.budget) }))
              .filter((x) => x.v < 0)
              .sort((a, b) => a.v - b.v)
              .slice(0, 3)
              .map((x) => x.name),
          }}
        />
      </div>
    </>
  );
}

/** One row for each account. The database returns a row per vertical: its actual is that
    vertical's, but its budget is the company's AOP every time, so the AOP is taken once. */
function byAccount(rows: any[]) {
  const out = new Map<string, any>();
  for (const r of rows) {
    const seen = out.get(r.account_id);
    if (seen) seen.actual += Number(r.actual);
    else out.set(r.account_id, { ...r, actual: Number(r.actual), budget: Number(r.budget) });
  }
  return [...out.values()].map(withVariance);
}
const withVariance = (r: any) => ({ ...r, variance: r.actual - r.budget, variance_pct: r.budget ? ((r.actual - r.budget) / r.budget) * 100 : null });

/** A month that Finance has frozen: the non payroll accounts are one line, with the cost of the department sheets. */
function asFrozen(rows: any[], sheets: number[]) {
  if (!sheets.length) return rows;
  const old = rows.filter(isAdmin), at = rows.findIndex(isAdmin), rest = rows.filter((r) => !isAdmin(r));
  const line = withVariance({ account_id: "admin", account_code: old[0]?.account_code ?? "", account_name: ADMIN_COST, account_type: "expense", actual: sheets.reduce((t, v) => t + v, 0), budget: sum(old, "budget") });
  return at < 0 ? [...rest, line] : [...rest.slice(0, at), line, ...rest.slice(at)];
}

function sum(rows: any[], key: "actual" | "budget") {
  return rows.reduce((a, r) => a + Number(r[key]), 0);
}

function VarianceTable({ rows, positiveIsGood }: { rows: any[]; positiveIsGood: boolean }) {
  if (!rows.length) return <div className="px-5 py-6 text-sm text-ink-subtle">No accounts to display.</div>;
  return (
    <div className="overflow-x-auto">
      <table className="fm-table">
        <thead>
          <tr>
            <th>Account</th>
            <th>Name</th>
            <th className="r">Actual</th>
            <th className="r">AOP</th>
            <th className="r">Variance</th>
            <th className="r">%</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const v = Number(r.variance), tone = (positiveIsGood ? v >= 0 : v <= 0) ? "text-edgreen" : "text-edred";
            return (
              <tr key={r.account_id}>
                <td className="font-mono text-[11px] text-ink-subtle">{r.account_code}</td>
                <td>{r.account_name}</td>
                <td className="r"><Money v={r.actual} /></td>
                <td className="r"><Money v={r.budget} /></td>
                <td className={`r font-bold ${tone}`}><Money v={v} plus /></td>
                <td className={`r font-bold ${tone}`}>
                  {r.variance_pct != null ? formatPct(Number(r.variance_pct), 1) : "—"}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function KpiTile({ label, actual, budget, positiveIsGood }: { label: string; actual: number; budget: number; positiveIsGood: boolean }) {
  const variance = actual - budget;
  const good = positiveIsGood ? variance >= 0 : variance <= 0;
  return (
    <div className="bg-card rounded-[14px] p-5 border border-[var(--border)] shadow-soft relative overflow-hidden">
      <div className="text-[11px] font-bold uppercase tracking-[0.9px] text-ink-subtle">{label}</div>
      <div className="mt-2 font-mono text-[20px] font-semibold leading-none text-navy">
        <Money v={actual} />
      </div>
      <div className="mt-2 text-[11px] text-ink-subtle">
        AOP: <Money v={budget} />, variance{" "}
        <span className={good ? "text-edgreen font-bold" : "text-edred font-bold"}><Money v={variance} plus /></span>
      </div>
    </div>
  );
}
