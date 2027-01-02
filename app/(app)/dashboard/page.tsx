import { redirect } from "next/navigation";
import { isOf, rowsOf, type Only } from "@/lib/supabase/rows";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import Cockpit from "@/components/dashboard/cockpit";
import BhTargetPopup from "@/components/dashboard/bh-target-popup";
import NoVertical from "@/components/ui/no-vertical";
import { addUp, byMonth, ebitda, loadYear, planEbitda, share, type Book } from "@/lib/dashboard-year";
import { teamOf } from "@/lib/aop/managing-directors";
import { myVerticals } from "@/lib/own-vertical";
import { loadSalesData } from "@/lib/sales/policy-rollups";
import { loadTasks } from "@/lib/tasks";
import { reachOf } from "@/lib/ideas";
import { loadRenewals } from "@/lib/path-to-aop";
import { istDate } from "@/lib/dept-costs/timeline";
import { fyFor } from "@/lib/dept-costs/model";
import { unitLabel } from "@/lib/scope";

export const dynamic = "force-dynamic";

export default async function DashboardPage({ searchParams }: { searchParams: { bu?: string; view?: string } }) {
  const user = await requireUser();
  const supabase = createClient();
  const { data: member, error: unread } = (await supabase.from("org_members").select("org_id, role, full_name, organizations(name)").eq("user_id", user.id).limit(1).maybeSingle()) as { data: any; error: any };
  if (unread) throw unread;
  if (!member) return null;
  const orgId = member.org_id as string, role = member.role as string;

  // A Business Head sees their own vertical, a Managing Director every vertical that reports to them, and nothing else.
  const mine = role === "bh" ? await myVerticals(supabase, orgId, user.id) : null, own = mine?.own ?? null;
  if (mine && !mine.ids.length) {
    if (await teamOf(supabase, orgId, user.id)) redirect("/md-review");
    return <NoVertical />;
  }

  const april = Number(fyFor(0).slice(3, 7));
  const [unitsQ, companiesQ, year, book, tasks, due, { data: people }] = await Promise.all([
    supabase.from("business_units").select("id, code, name, company_id, manager_user_id").eq("org_id", orgId).eq("is_active", true).order("code"),
    supabase.from("companies").select("id, name, short_code").eq("org_id", orgId).eq("is_active", true).order("sort_order"),
    loadYear(supabase, orgId, mine?.only),
    loadBook(supabase, orgId, mine?.only),
    loadTasks(supabase, { orgId, role, userId: user.id }),
    // The page stands without the policy register.
    loadRenewals(supabase, orgId, { from: `${april}-04-01`, to: `${april + 1}-03-31` }, mine?.only).catch((e) => { console.error("dashboard renewals", e); return { renewals: [], sample: false }; }),
    supabase.from("org_members").select("user_id, full_name").eq("org_id", orgId),
  ]);
  const named = new Map(((people as any[]) ?? []).map((p) => [p.user_id, p.full_name as string | null]));
  const list = rowsOf(unitsQ).filter((v) => isOf(mine?.only, v.id)).map(({ manager_user_id, ...v }) => ({ ...v, head: named.get(manager_user_id) ?? null }));
  const person = member.full_name || (user.user_metadata?.full_name as string | undefined) || user.email?.split("@")[0] || "there";

  // What the Business Head is told on arrival: the months of their own vertical that have ended.
  const done = year.months.filter((m) => m.state === "done").length, t = addUp(byMonth(year.units.filter((u) => u.id === own?.id), year.months.length).slice(0, done));
  const row = own && done && t.planRev > 0 ? { bu_id: own.id, actual_revenue: t.rev, aop_revenue: t.planRev, actual_expense: t.exp, aop_expense: t.planExp, actual_profit: ebitda(t), aop_profit: planEbitda(t), rev_attainment_pct: share(t.rev, t.planRev) } : null;

  return (
    <>
      {row && <BhTargetPopup row={row} name={person} unit={mine!.one ? undefined : unitLabel(own!)} period={done > 1 ? `${year.months[0].label.split(" ")[0]} to ${year.months[done - 1].label}` : year.months[0].label} />}
      <Cockpit key={searchParams.bu ?? ""} open={searchParams.bu} start={searchParams.view} login={user.id} mine={user.user_metadata?.dashboard} year={year} book={book.rows} bookLabel={book.label} verticals={list} companies={rowsOf(companiesQ)} locked={!!mine?.one} person={person} org={(mine?.units.map(unitLabel).join(", ") ?? member.organizations?.name ?? "The company") as string} tasks={tasks} renewals={due.renewals.filter((r) => r.status !== "renewed")} reach={reachOf(due.renewals)} today={istDate()} />
    </>
  );
}

/** The policy book, added up by vertical, month, line of business and state. */
async function loadBook(supabase: ReturnType<typeof createClient>, orgId: string, only?: Only): Promise<{ rows: Book; label: string }> {
  try {
    const { rows, productLines, label } = await loadSalesData(supabase, orgId);
    const name = new Map(productLines.map((p) => [p.id, p.name])), by = new Map<string, Book[number]>(), april = Number(fyFor(0).slice(3, 7));
    for (const r of rows) {
      if (r.window !== "current" || !r.business_unit_id || !isOf(only, r.business_unit_id)) continue;
      const [y, m] = (r.month ?? "").split("-").map(Number), i = m ? (y - april) * 12 + m - 4 : -1;
      const b = { unit: r.business_unit_id, month: i >= 0 && i < 12 ? i : null, product: name.get(r.product_line_id ?? "") ?? null, state: r.state, revenue: 0 }, k = `${b.unit}|${b.month}|${b.product}|${b.state}`;
      if (!by.has(k)) by.set(k, b);
      by.get(k)!.revenue += r.brokerage;
    }
    return { rows: [...by.values()].map((b) => ({ ...b, revenue: Math.round(b.revenue) })), label };
  } catch (e) {
    console.error("dashboard policies", e);
    return { rows: [], label: "the last 12 months" }; // the policy book is optional
  }
}
