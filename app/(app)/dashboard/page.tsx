import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import Cockpit from "@/components/dashboard/cockpit";
import BhTargetPopup from "@/components/dashboard/bh-target-popup";
import NoVertical from "@/components/ui/no-vertical";
import { addUp, byMonth, ebitda, loadYear, planEbitda, share, type Book } from "@/lib/dashboard-year";
import { teamOf } from "@/lib/aop/managing-directors";
import { ownVertical } from "@/lib/own-vertical";
import { loadSalesData } from "@/lib/sales/policy-rollups";
import { loadTasks } from "@/lib/tasks";
import { fyFor } from "@/lib/dept-costs/model";

export const dynamic = "force-dynamic";

export default async function DashboardPage({ searchParams }: { searchParams: { bu?: string } }) {
  const user = await requireUser();
  const supabase = createClient();
  const { data: member } = (await supabase.from("org_members").select("org_id, role, full_name, organizations(name)").eq("user_id", user.id).limit(1).single()) as { data: any };
  if (!member) return null;
  const orgId = member.org_id as string, role = member.role as string;

  // A Business Head sees their own vertical and nothing else.
  const own = role === "bh" ? await ownVertical(supabase, orgId, user.id) : null;
  if (role === "bh" && !own) {
    if (await teamOf(supabase, orgId, user.id)) redirect("/md-review"); // a Managing Director without a vertical of their own
    return <NoVertical />;
  }

  const [{ data: verticals }, { data: companies }, year, book, tasks, seeded] = await Promise.all([
    supabase.from("business_units").select("id, code, name, company_id").eq("org_id", orgId).eq("is_active", true).order("code"),
    supabase.from("companies").select("id, name, short_code").eq("org_id", orgId).eq("is_active", true).order("sort_order"),
    loadYear(supabase, orgId, own?.id),
    loadBook(supabase, orgId, own?.id),
    loadTasks(supabase, { orgId, role, userId: user.id }),
    supabase.from("policy_register").select("id", { count: "exact", head: true }).eq("org_id", orgId).like("policy_no", "POL-SEED-%"),
  ]);
  const list = ((verticals as any[]) ?? []).filter((v) => !own || v.id === own.id);
  const person = member.full_name || (user.user_metadata?.full_name as string | undefined) || user.email?.split("@")[0] || "there";

  // What the Business Head is told on arrival: the months that have ended.
  const done = year.months.filter((m) => m.state === "done").length, t = addUp(byMonth(year.units, year.months.length).slice(0, done));
  const row = own && done && t.planRev > 0 ? { bu_id: own.id, actual_revenue: t.rev, aop_revenue: t.planRev, actual_expense: t.exp, aop_expense: t.planExp, actual_profit: ebitda(t), aop_profit: planEbitda(t), rev_attainment_pct: share(t.rev, t.planRev) } : null;

  return (
    <>
      {row && <BhTargetPopup row={row} name={own!.name} period={done > 1 ? `${year.months[0].label.split(" ")[0]} to ${year.months[done - 1].label}` : year.months[0].label} />}
      <Cockpit key={searchParams.bu ?? ""} open={searchParams.bu} year={year} book={book} verticals={list} companies={(companies as any[]) ?? []} locked={!!own} person={person} sampleBook={!!seeded.count} org={(own?.name ?? member.organizations?.name ?? "The company") as string} tasks={tasks} />
    </>
  );
}

/** The policy book, added up by vertical, month, line of business and state. */
async function loadBook(supabase: ReturnType<typeof createClient>, orgId: string, only?: string): Promise<Book> {
  try {
    const { rows, productLines } = await loadSalesData(supabase, orgId);
    const name = new Map(productLines.map((p) => [p.id, p.name])), by = new Map<string, Book[number]>(), april = Number(fyFor(0).slice(3, 7));
    for (const r of rows) {
      if (r.window !== "current" || !r.business_unit_id || (only && r.business_unit_id !== only)) continue;
      const [y, m] = (r.month ?? "").split("-").map(Number), i = m ? (y - april) * 12 + m - 4 : -1;
      const b = { unit: r.business_unit_id, month: i >= 0 && i < 12 ? i : null, product: name.get(r.product_line_id ?? "") ?? null, state: r.state, revenue: 0 }, k = `${b.unit}|${b.month}|${b.product}|${b.state}`;
      if (!by.has(k)) by.set(k, b);
      by.get(k)!.revenue += r.brokerage;
    }
    return [...by.values()].map((b) => ({ ...b, revenue: Math.round(b.revenue) }));
  } catch {
    return []; // the policy book is optional
  }
}
