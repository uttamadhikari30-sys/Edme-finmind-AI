import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import Stat, { Stats } from "@/components/ui/stat";
import PageHeader from "@/components/ui/page-header";
import EmptyState from "@/components/ui/empty-state";
import { formatPct } from "@/lib/utils";
import Money from "@/components/ui/money";
import PeriodSelector from "@/components/ui/period-selector";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import { begun, monthChoices, yearOf } from "@/lib/month-list";
import { loadMonths } from "@/lib/periods";
import { loadLines } from "@/lib/dashboard-year";
import { accountName, groupedIn } from "@/lib/pl/month-cost";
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
  const [book, accounts] = await Promise.all([loadLines(supabase, orgId, undefined, { fy }), supabase.from("chart_of_accounts").select("account_code, account_name, account_type").eq("org_id", orgId)]);
  const rows = byAccount(book, month, rowsOf(accounts));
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

      <Stats className="mb-4">
        <KpiTile label="Revenue Actual vs AOP" actual={totals.actualRev} budget={totals.budgetRev} positiveIsGood />
        <KpiTile label="Expense Actual vs AOP" actual={totals.actualExp} budget={totals.budgetExp} positiveIsGood={false} />
        <KpiTile label="EBITDA Actual vs AOP" actual={netActual} budget={netBudget} positiveIsGood />
      </Stats>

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

/** One row for each account with an actual or an AOP in the month, from the books that every other page shows: Retail has
 *  its distribution fees in them, and in a month that Finance has frozen the cost entered is one line. */
function byAccount(book: Awaited<ReturnType<typeof loadLines>>, month: { id: string; start_date: string }, accounts: any[]) {
  const grouped = groupedIn([month], book.cost), codes = new Map<string, string>(), out = new Map<string, any>(), key = (c: any) => `${c.account_type}|${accountName(c, grouped)}`;
  for (const a of accounts.sort((x, y) => y.account_code.localeCompare(x.account_code))) codes.set(key(a), a.account_code);
  const add = (c: any, v: number, side: "actual" | "budget") => {
    if (c.account_type !== "revenue" && c.account_type !== "expense") return;
    const k = key(c), row = out.get(k) ?? { account_id: k, account_code: codes.get(k) ?? "", account_name: accountName(c, grouped), account_type: c.account_type, actual: 0, budget: 0 };
    row[side] += v; out.set(k, row);
  };
  for (const r of book.ledger) if (r.journal_entries.period_id === month.id) {
    const net = (Number(r.credit_amount) || 0) - (Number(r.debit_amount) || 0);
    add(r.chart_of_accounts, r.chart_of_accounts.account_type === "revenue" ? net : -net, "actual");
  }
  for (const r of book.plan) if (r.period_id === month.id) add(r.chart_of_accounts, Number(r.amount) || 0, "budget");
  return [...out.values()].filter((r) => r.actual || r.budget).sort((a, b) => a.account_code.localeCompare(b.account_code) || a.account_name.localeCompare(b.account_name))
    .map((r) => ({ ...r, variance: r.actual - r.budget, variance_pct: r.budget ? ((r.actual - r.budget) / r.budget) * 100 : null }));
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
            <th className="r act">Actual</th>
            <th className="r aop">AOP</th>
            <th className="r">Variance</th>
            <th className="r">%</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const v = Number(r.variance), tone = (positiveIsGood ? v >= 0 : v <= 0) ? "text-edgreen" : "text-edred";
            return (
              <tr key={r.account_id}>
                <td className="font-mono text-[12px] text-ink-subtle">{r.account_code}</td>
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
    <Stat label={label} value={<Money v={actual} />}
      sub={<>AOP: <Money v={budget} />, variance <span className={good ? "font-semibold text-edgreen" : "font-semibold text-edred"}><Money v={variance} plus /></span></>} />
  );
}
