import { redirect } from "next/navigation";
import PayrollClient from "@/components/payroll/payroll-client";
import { planYear } from "@/lib/aop/plan-year";
import { requireUser } from "@/lib/auth";
import { actualYears, baseYear, bookYears, type Book } from "@/lib/dept-costs/model";
import { istDate } from "@/lib/dept-costs/timeline";
import { loadPayroll, payrollMember } from "@/lib/payroll/server";
import { loadPageRules } from "@/lib/allocation/sharing";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Entered by Finance, the CFO and the Owner, and seen by them only. ?view=actual&year=2027 opens that year's actual. */
export default async function PayrollCostPage({ searchParams }: { searchParams: { year?: string; view?: string } }) {
  const user = await requireUser(), supabase = createClient(), member = await payrollMember(supabase, user.id);
  if (!member) redirect("/dashboard");
  const today = istDate(), years = bookYears(today), inHand = (await planYear(supabase, member.orgId)).fy, book: Book = searchParams.view === "actual" ? "actual" : "aop";
  const first: Record<Book, string> = { aop: inHand, actual: actualYears(today)[0].fy }, fy = years[book].find((y) => y.slice(3, 7) === searchParams.year) ?? first[book];
  const [data, rules] = await Promise.all([loadPayroll(supabase, member.orgId, baseYear(today, book, fy)), loadPageRules(supabase, member.orgId, true)]);
  return <PayrollClient key={`${book} ${fy}`} data={data} today={today} years={years} book={book} of={{ ...first, [book]: fy }} unfreezes={member.role !== "finance"} rules={rules} />;
}
