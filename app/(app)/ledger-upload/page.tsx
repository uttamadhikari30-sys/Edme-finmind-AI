import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import ActualRevenue from "@/components/ledger/actual-revenue";
import AopFile from "@/components/ledger/aop-file";
import LedgerUploadClient from "@/components/ledger/ledger-upload-client";
import { fyFor } from "@/lib/dept-costs/model";
import { monthChoices } from "@/lib/month-list";
import { SETUP_028 } from "@/lib/setup";
import { rowsOf } from "@/lib/supabase/rows";

export const dynamic = "force-dynamic";

export default async function LedgerUploadPage() {
  const user = await requireUser();
  const supabase = createClient();

  const { data: membership, error: unread } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (unread) throw unread;
  if (!membership) return null;
  const orgId = membership.org_id;

  const [accountsQ, periodsQ, historyQ, unitsQ] = await Promise.all([
    supabase
      .from("chart_of_accounts")
      .select("id, account_code, account_name, account_type")
      .eq("org_id", orgId)
      .order("account_code"),
    supabase
      .from("fiscal_periods")
      .select("id, period_label, start_date, end_date, status")
      .eq("org_id", orgId)
      .order("start_date"),
    supabase
      .from("ledger_uploads")
      .select("id, filename, data_type, row_count, status, uploaded_at")
      .eq("org_id", orgId)
      .order("uploaded_at", { ascending: false })
      .limit(20),
    supabase
      .from("business_units")
      .select("id, code, name")
      .eq("org_id", orgId)
      .order("code"),
  ]);

  return (
    <>
      <PageHeader
        title="Ledger Upload"
        subtitle="Import actual figures from Infor SunSystem or the revenue system. All reports update once the entries are posted."
      />
      {["owner", "cfo", "finance"].includes(membership.role) && (
        <div className="mb-4 space-y-4">
          <ActualRevenue />
          {SETUP_028 && <AopFile fy={fyFor(0)} />}
        </div>
      )}
      <LedgerUploadClient
        orgId={orgId}
        accounts={rowsOf(accountsQ)}
        periods={monthChoices(rowsOf(periodsQ))}
        history={rowsOf(historyQ)}
        bus={rowsOf(unitsQ)}
      />
    </>
  );
}
