import { redirect } from "next/navigation";
import PayrollClient from "@/components/payroll/payroll-client";
import { requireUser } from "@/lib/auth";
import { loadPayroll, payrollMember, payrollYears } from "@/lib/payroll/server";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/** Entered by Finance, the CFO and the Owner, and seen by them only. */
export default async function PayrollCostPage({ searchParams }: { searchParams: { year?: string } }) {
  const user = await requireUser(), supabase = createClient(), member = await payrollMember(supabase, user.id);
  if (!member) redirect("/dashboard");
  const years = payrollYears(), data = await loadPayroll(supabase, member.orgId, payrollYears(searchParams.year)[0]);
  return <PayrollClient key={data.fy} data={data} years={years} unfreezes={member.role !== "finance"} />;
}
