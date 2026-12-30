import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import ControlsClient from "@/components/controls/controls-client";
import { loadControls } from "@/lib/controls/load";
import { SETUP_028 } from "@/lib/setup";

export const dynamic = "force-dynamic";

export default async function ControlsPage() {
  // The review of the ledger is part of closing a month.
  if (SETUP_028) redirect("/month-close#review");
  const user = await requireUser(), supabase = createClient();
  const { data: member, error: unread } = await supabase.from("org_members").select("org_id").eq("user_id", user.id).limit(1).maybeSingle();
  if (unread) throw unread;
  if (!member) return null;
  return (
    <>
      <PageHeader title="Control Alerts" subtitle="Automated control review of the ledger: duplicates, outliers, unbalanced entries and pending postings." />
      <ControlsClient {...await loadControls(supabase, (member as any).org_id)} />
    </>
  );
}
