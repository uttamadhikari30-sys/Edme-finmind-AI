import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import DataCutsClient from "@/components/sales/data-cuts-client";
import { loadDataCuts } from "@/lib/sales/data-cuts-loader";
import { DATA_CUT_VIEWERS } from "@/lib/sales/data-cuts-access";
import { SETUP_EDITORS } from "@/lib/sales/data-cuts-setup";

export const dynamic = "force-dynamic";

export default async function DataCutsPage() {
  await requireUser();
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data, error: unread } = await supabase.from("org_members").select("org_id, role").eq("user_id", user?.id ?? "").limit(1).maybeSingle();
  if (unread) throw unread;
  const role = String((data as any)?.role ?? "").toLowerCase();
  if (!data || !DATA_CUT_VIEWERS.includes(role)) redirect("/dashboard");
  const dc = await loadDataCuts(supabase, (data as any).org_id);
  return (
    <>
      <PageHeader title="MIS & AOP Data Cuts" subtitle="Revenue by reporting layer, New / Renewal, LOB, geography and branch — premium, brokerage, reward and KPIs" />
      <DataCutsClient dc={dc} canEdit={SETUP_EDITORS.includes(role)} />
    </>
  );
}
