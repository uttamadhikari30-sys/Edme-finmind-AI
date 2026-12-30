import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import MisDeckClient, { type MisDeck } from "@/components/mis/mis-deck-client";
import NoMonthYet from "@/components/ui/no-month-yet";
import { loadPerformance } from "@/lib/performance";
import { loadMonths, standingOf } from "@/lib/periods";
import { rowsOf } from "@/lib/supabase/rows";
import { unassigned } from "@/lib/unassigned";

export const dynamic = "force-dynamic";
const TAX = 0.25;

export default async function MISDeckPage() {
  await requireUser();
  const supabase = createClient();

  const { data: { user } } = await supabase.auth.getUser();
  const { data: member, error } = (await supabase
    .from("org_members").select("org_id, role").eq("user_id", user?.id ?? "").limit(1).maybeSingle()) as
    { data: { org_id: string; role: string } | null; error: any };
  if (error) throw error;
  if (!member) return null;
  if ((member.role || "").toLowerCase() === "bh") redirect("/dashboard");
  const orgId = member.org_id;

  const [unitsQ, perf, { ended, endedIds }, monthlyQ] = await Promise.all([
    supabase.from("business_units").select("id, code, name").eq("org_id", orgId).order("code"),
    loadPerformance(supabase, orgId),
    loadMonths(supabase, orgId),
    supabase.rpc("fn_monthly_pl", { p_org_id: orgId }),
  ]);

  const { revenue, expense: cost, revAOP: aopRevenue, expAOP: aopCost } = perf.company;
  const ebitda = revenue - cost;
  const aopEbitda = aopRevenue - aopCost;
  const pat = ebitda > 0 ? ebitda * (1 - TAX) : ebitda;

  const units = rowsOf(unitsQ), rest = unassigned(perf, units.map((b) => b.id));
  const verticals = units
    .map((b) => {
      const v = perf.of(b.id);
      return { name: `${b.code} · ${b.name}`, actual: v.revenue, aop: v.revAOP, attainment: v.revAOP > 0 ? (v.revenue / v.revAOP) * 100 : null };
    })
    .filter((v) => v.actual || v.aop)
    .sort((a, b) => b.actual - a.actual);

  const costLines = perf.accounts.filter((a) => a.type === "expense").map((a) => ({ name: a.name, aop: a.aop, actual: a.actual })).sort((a, b) => b.actual - a.actual);

  // The database returns every month of every year; the deck holds the posted ones of this year.
  const monthly = rowsOf(monthlyQ)
    .filter((m) => endedIds.has(m.period_id))
    .map((m) => ({ label: String(m.period_label), revenue: Number(m.revenue), expense: Number(m.expense) }));
  const asAt = monthly.at(-1)?.label;
  if (!asAt) return <NoMonthYet title="MIS Presentation" subtitle={`Monthly MIS review, ${perf.fy}`} body="The presentation is prepared from the months that have their revenue and cost posted." />;

  const deck: MisDeck = {
    org: "Edme Insurance Brokers Limited",
    fy: perf.fy,
    asAt,
    state: standingOf(ended),
    monthsPosted: monthly.length,
    company: {
      revenue, cost, ebitda, pat,
      margin: revenue > 0 ? (ebitda / revenue) * 100 : 0,
      patMargin: revenue > 0 ? (pat / revenue) * 100 : 0,
      aopRevenue, aopCost, aopEbitda,
      taxRate: TAX * 100,
    },
    monthly,
    verticals,
    rest: rest && (Math.abs(rest.revenue) >= 1 || Math.abs(rest.revAOP) >= 1) ? { actual: rest.revenue, aop: rest.revAOP } : null,
    costLines,
  };

  return (
    <>
      <PageHeader title="MIS Presentation" subtitle={`Monthly MIS review, ${perf.fy}, as at ${asAt}`} />
      <MisDeckClient deck={deck} />
    </>
  );
}
