import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import AopPhasingClient, { type PhaseRow } from "@/components/aop/aop-phasing-client";
import { pattern, totalOf } from "@/lib/aop/months";
import type { UnitBook } from "@/lib/pl/books";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { ALL_MONTHS, booksOf, planSource, scopedValues, type CostOverride } from "@/lib/pl/head-data";
import { computeHead } from "@/lib/pl/head-structure";
import { rowsOf } from "@/lib/supabase/rows";

export const dynamic = "force-dynamic";

const USED = ["NEW", "RENEWAL", "CONSULT", "NET_REV", "FEES", "NET_FEES", "EBITDA"];

export default async function AopPhasingPage() {
  const user = await requireUser(), supabase = createClient();
  const { data: member, error: unread } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (unread) throw unread;
  if (!member) return null;
  const orgId = (member as any).org_id as string;
  if (!["owner", "cfo", "finance"].includes(((member as any).role as string).toLowerCase())) redirect("/dashboard");

  const [cost, units] = await Promise.all([loadCostConfig(supabase, orgId), supabase.from("business_units").select("id, code, name").eq("org_id", orgId).eq("is_active", true).order("code")]);
  const books = booksOf("aop_plan", cost)!, version = await supabase.from("aop_versions").select("status").eq("org_id", orgId).eq("fiscal_year", books.nextFy).maybeSingle();
  if (version.error) throw version.error;

  // The figures of AOP P&L (Monthly). What is not with a vertical is a row of its own, so that the rows add up to the company.
  const list = rowsOf<{ id: string; code: string; name: string }>(units);
  const table = (c: CostOverride) => {
    const year = (ids?: string[]) => ALL_MONTHS.map((m) => computeHead(scopedValues("aop_plan", [m], c, ids))), own = list.map((b) => year([b.id]));
    return [...own, year().map((w, m) => Object.fromEntries(USED.map((k) => [k, w[k] - totalOf(own.map((v) => v[m][k]))])))];
  };
  const now = table(cost), free = books.split?.version ? table({ ...cost, ahead: { ...books, split: undefined } }) : now; // free: without any percentages
  const revenue = (u: UnitBook) => ALL_MONTHS.map((m) => u.aop.sales[m] + u.aop.consult[m]), company = ALL_MONTHS.map((m) => totalOf(books.units.map((u) => revenue(u)[m])));
  const rows = [...list, { id: "", code: "", name: "Not assigned to a vertical" }].map((b, i): PhaseRow => {
    const u = books.units.find((x) => (x.id ?? "") === b.id), v = now[i], renewals = v.map((x) => x.RENEWAL), joiners = u?.next?.joiners ?? ALL_MONTHS.map(() => 0);
    return {
      ...b, fresh: totalOf(v.map((x) => x.NEW)), falls: u?.next ? pattern(revenue(u), company) : free[i].map((x) => x.NEW), sells: u?.sells,
      renewals, undated: u?.next ? u.next.undated : u && !u.renews ? totalOf(renewals) : 0, consult: v.map((x) => x.CONSULT), paid: totalOf(v.map((x) => x.NET_REV)) > 0 ? totalOf(v.map((x) => x.FEES)) / totalOf(v.map((x) => x.NET_REV)) : 0, joiners, other: v.map((x, m) => x.NET_FEES - x.EBITDA - joiners[m]),
    };
  });
  if (now[list.length].every((v) => USED.every((k) => Math.abs(v[k]) < 1))) rows.pop();

  return (
    <>
      <PageHeader title="Monthly Phasing" subtitle={`${books.nextFy}. How the annual AOP falls over its months`} />
      <AopPhasingClient
        key={`${books.nextFy}-${books.split?.version ?? 0}`} fiscalYear={books.nextFy} basisYear={books.fy} rows={rows} split={books.split ?? { version: 0, own: {} }}
        locked={["frozen", "approved"].includes((version.data as any)?.status)} source={planSource(cost)}
      />
    </>
  );
}
