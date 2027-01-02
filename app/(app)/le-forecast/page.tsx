import { createClient } from "@/lib/supabase/server";
import { isOf, rowsOf } from "@/lib/supabase/rows";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import LatestEstimate from "@/components/le-forecast/latest-estimate";
import EstimateEntry, { type OpenMonth } from "@/components/le-forecast/estimate-entry";
import NoVertical from "@/components/ui/no-vertical";
import { byMonth, expected, loadYear } from "@/lib/dashboard-year";
import type { LeEntry } from "@/lib/estimate";
import { myVerticals } from "@/lib/own-vertical";
import { loadRenewals, monthsLeft } from "@/lib/path-to-aop";
import { unitLabel } from "@/lib/scope";

export const dynamic = "force-dynamic";

export default async function LatestEstimatePage() {
  const user = await requireUser();
  const supabase = createClient();
  const { data: member, error: unread } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (unread) throw unread;
  if (!member) return null;
  const orgId = member.org_id as string;

  // A Business Head sees their own vertical, and enters its open months. A Managing Director sees all of theirs.
  const mine = member.role === "bh" ? await myVerticals(supabase, orgId, user.id) : null, own = mine?.own;
  if (mine && !mine.ids.length) return <NoVertical />;

  const [year, unitsQ, companiesQ] = await Promise.all([
    loadYear(supabase, orgId, mine?.only),
    supabase.from("business_units").select("id, code, name, company_id").eq("org_id", orgId).eq("is_active", true).order("code"),
    supabase.from("companies").select("id, name, short_code").eq("org_id", orgId).eq("is_active", true).order("sort_order"),
  ]);
  const done = year.months.filter((m) => m.state === "done").length;

  return (
    <>
      <PageHeader title="Latest Estimate" subtitle={`${mine ? `${mine.one ? unitLabel(mine.units[0]) : "Your verticals"}, ` : ""}${year.fy}: actual for the months posted, estimated for the rest`} />
      <LatestEstimate year={year} verticals={mine?.one ? mine.units : rowsOf(unitsQ).filter((v) => isOf(mine?.only, v.id))} companies={rowsOf(companiesQ)} locked={!!mine?.one}>
        {own && <Entry supabase={supabase} orgId={orgId} unit={own.id} name={mine.one ? undefined : unitLabel(own)} year={{ ...year, units: year.units.filter((u) => u.id === own.id) }} done={done} />}
      </LatestEstimate>
    </>
  );
}

async function Entry({ supabase, orgId, unit, name, year, done }: { supabase: ReturnType<typeof createClient>; orgId: string; unit: string; /** Where others are on the page too. */ name?: string; /** With this vertical only. */ year: Awaited<ReturnType<typeof loadYear>>; done: number }) {
  const [{ data: lines, error }, due] = await Promise.all([
    supabase.from("le_forecast_lines").select("period_label, premium, brokerage_pct, conversion_pct, pipeline").eq("org_id", orgId).eq("business_unit_id", unit).eq("fiscal_year", year.fy),
    // The page stands without the policy list.
    loadRenewals(supabase, orgId, monthsLeft(done), unit).then((r) => r.renewals).catch(() => null),
  ]);
  if (error) throw error;
  const n = year.months.length, plain = byMonth(year.units, n), pace = expected(year.units.map(({ typed: _, ...u }) => u), done);
  const april = Number(year.fy.slice(3, 7)), monthOf = (d: string) => (Number(d.slice(0, 4)) - april) * 12 + Number(d.slice(5, 7)) - 4;
  const months: OpenMonth[] = year.months.map((m, i) => ({
    label: m.label, state: m.state, aop: plain[i]?.planRev ?? 0, atPace: pace[i]?.rev ?? 0,
    due: due && due.reduce((t, r) => (monthOf(r.expiry) === i && r.status !== "lost" ? t + r.amount : t), 0),
  })).slice(done);
  const saved = Object.fromEntries(((lines as any[]) ?? []).map((l) => [l.period_label, { premium: Number(l.premium) || 0, brokerage_pct: Number(l.brokerage_pct) || 0, conversion_pct: Number(l.conversion_pct) || 0, pipeline: Number(l.pipeline) || 0 } as LeEntry]));
  return <EstimateEntry fiscalYear={year.fy} vertical={name} months={months} saved={saved} />;
}
