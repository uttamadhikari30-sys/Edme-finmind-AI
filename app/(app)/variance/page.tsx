import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import PageHeader from "@/components/ui/page-header";
import EmptyState from "@/components/ui/empty-state";
import { formatINR, formatPct } from "@/lib/utils";
import PeriodSelector from "@/components/ui/period-selector";
import AIInsightsCard from "@/components/ai/ai-insights-card";
import { yearToDate } from "@/lib/periods";

export const dynamic = "force-dynamic";

export default async function VariancePage({
  searchParams,
}: {
  searchParams: { period?: string; budget?: string };
}) {
  const user = await requireUser();
  const supabase = createClient();
  const { data: membership } = await supabase
    .from("org_members")
    .select("org_id")
    .eq("user_id", user.id)
    .limit(1)
    .single();
  if (!membership) return null;
  const orgId = membership.org_id;

  const [{ data: periods }, { data: budgets }] = await Promise.all([
    supabase
      .from("fiscal_periods")
      .select("id, period_label, start_date, end_date")
      .eq("org_id", orgId)
      .order("start_date"),
    supabase
      .from("budgets")
      .select("id, name, fiscal_year")
      .eq("org_id", orgId)
      .order("created_at", { ascending: false }),
  ]);

  const { ended, current, year } = yearToDate((periods as any[]) ?? []);
  const defaultPeriod = (ended[ended.length - 1] ?? current ?? year[0] ?? periods?.[periods.length - 1])?.id;
  const periodId = searchParams.period || defaultPeriod;
  const budgetId = searchParams.budget || budgets?.[0]?.id;

  if (!periods?.length || !budgets?.length || !periodId || !budgetId) {
    return (
      <>
        <PageHeader title="Variance Analysis" subtitle="Actual against AOP by account" />
        <Card>
          <CardBody>
            <EmptyState
              title="No AOP is available for comparison"
              body="This report compares actual figures with the AOP once an AOP has been approved for the year."
            />
          </CardBody>
        </Card>
      </>
    );
  }

  const { data: variance } = await supabase.rpc("fn_variance_analysis", {
    p_org_id: orgId,
    p_period_id: periodId,
    p_budget_id: budgetId,
  });

  const rows = byAccount((variance ?? []) as any[]);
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
        title="Variance Analysis"
        subtitle="Actual against AOP. A positive variance is favourable for revenue and adverse for expense."
        right={<PeriodSelector periods={periods ?? []} active={periodId} basePath="/variance" />}
      />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 mb-5">
        <KpiTile label="Revenue Actual vs AOP" actual={totals.actualRev} budget={totals.budgetRev} positiveIsGood />
        <KpiTile label="Expense Actual vs AOP" actual={totals.actualExp} budget={totals.budgetExp} positiveIsGood={false} />
        <KpiTile label="Net Income Actual vs AOP" actual={netActual} budget={netBudget} positiveIsGood />
      </div>

      <Card>
        <CardHeader title="Revenue · Actual vs AOP" tag={{ label: formatINR(totalsVarRev, { compact: true }), tone: totalsVarRev >= 0 ? "green" : "red" }} />
        <CardBody className="p-0">
          <VarianceTable rows={revenue} />
        </CardBody>
      </Card>

      <Card className="mt-4">
        <CardHeader title="Expense · Actual vs AOP" tag={{ label: formatINR(totalsVarExp, { compact: true }), tone: totalsVarExp <= 0 ? "green" : "red" }} />
        <CardBody className="p-0">
          <VarianceTable rows={expense} />
        </CardBody>
      </Card>

      <div className="mt-4">
        <AIInsightsCard
          page="variance"
          density="wide"
          title="FINMIND Advisor"
          context={{
            org: "Edme Insurance Brokers Limited",
            revenue_actual_lakh: +(totals.actualRev / 1e5).toFixed(1),
            revenue_budget_lakh: +(totals.budgetRev / 1e5).toFixed(1),
            revenue_variance_lakh: +(totalsVarRev / 1e5).toFixed(1),
            expense_actual_lakh: +(totals.actualExp / 1e5).toFixed(1),
            expense_budget_lakh: +(totals.budgetExp / 1e5).toFixed(1),
            expense_variance_lakh: +(totalsVarExp / 1e5).toFixed(1),
            net_actual_lakh: +(netActual / 1e5).toFixed(1),
            net_budget_lakh: +(netBudget / 1e5).toFixed(1),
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
  return [...out.values()].map((r) => ({ ...r, variance: r.actual - r.budget, variance_pct: r.budget ? ((r.actual - r.budget) / r.budget) * 100 : null }));
}

function sum(rows: any[], key: "actual" | "budget") {
  return rows.reduce((a, r) => a + Number(r[key]), 0);
}

function VarianceTable({ rows }: { rows: any[] }) {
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
            const v = Number(r.variance);
            return (
              <tr key={r.account_id}>
                <td className="font-mono text-[11px] text-ink-subtle">{r.account_code}</td>
                <td>{r.account_name}</td>
                <td className="r">{formatINR(Number(r.actual), { compact: true })}</td>
                <td className="r">{formatINR(Number(r.budget), { compact: true })}</td>
                <td className={`r font-bold ${v >= 0 ? "text-edgreen" : "text-edred"}`}>
                  {formatINR(v, { compact: true })}
                </td>
                <td className={`r font-bold ${v >= 0 ? "text-edgreen" : "text-edred"}`}>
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
        {formatINR(actual, { compact: true })}
      </div>
      <div className="mt-2 text-[11px] text-ink-subtle">
        AOP: {formatINR(budget, { compact: true })} ·{" "}
        <span className={good ? "text-edgreen font-bold" : "text-edred font-bold"}>
          {variance >= 0 ? "+" : ""}{formatINR(variance, { compact: true })}
        </span>
      </div>
    </div>
  );
}
