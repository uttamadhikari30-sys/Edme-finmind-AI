import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import TierRulesEditor from "@/components/vpb/tier-rules-editor";
import { loadTiers } from "@/lib/vpb/tiers";

export const dynamic = "force-dynamic";

export default async function VpbTiersPage() {
  const user = await requireUser(), supabase = createClient();
  const { data: member, error: unread } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (unread) throw unread;
  if (!member) return null;
  const orgId = (member as any).org_id as string, role = ((member as any).role as string).toLowerCase();
  if (role === "bh") redirect("/dashboard");

  return (
    <>
      <PageHeader title="VPB Tiers" subtitle="What share of the variable pay pool a Business Head earns" />
      <TierRulesEditor orgId={orgId} tiers={await loadTiers(supabase, orgId)} canEdit={["owner", "cfo"].includes(role)} />
    </>
  );
}
