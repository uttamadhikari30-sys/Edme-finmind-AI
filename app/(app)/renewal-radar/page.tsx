import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { fetchAll } from "@/lib/supabase/fetch-all";
import PageHeader from "@/components/ui/page-header";
import RenewalRadarClient, { type PolicyRow } from "@/components/renewal/renewal-radar-client";
import { ownVertical } from "@/lib/own-vertical";
import ImportPolicies from "@/components/renewal/import-policies";
import { dayLabel, istDate } from "@/lib/dept-costs/timeline";
import NoVertical from "@/components/ui/no-vertical";

export const dynamic = "force-dynamic";

export default async function RenewalRadarPage() {
  await requireUser();
  const supabase = createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: membership, error: unread } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user?.id ?? "")
    .limit(1)
    .maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (unread) throw unread;
  if (!membership) return null;
  const orgId = membership.org_id;
  const role = membership.role;

  // Business Heads see only their own vertical.
  let scopeBuId: string | null = null;
  if (role === "bh" && user) {
    const mine = await ownVertical(supabase, orgId, user.id);
    if (!mine) return <NoVertical />;
    scopeBuId = mine.id;
  }

  const rows = await fetchAll((from, to) => {
    let q = supabase
      .from("policy_register")
      .select(
        `id, policy_no, insurer, inception_date, expiry_date, premium, brokerage_pct,
         brokerage_amt, status, renewal_status, renewal_probability, business_unit_id, is_sample,
         clients(name), business_units(code, name), product_lines(name)`
      )
      .eq("org_id", orgId);
    if (scopeBuId) q = q.eq("business_unit_id", scopeBuId);
    return q.order("expiry_date", { ascending: true }).order("id").range(from, to);
  });

  const policies: PolicyRow[] = (rows ?? []).map((r: any) => ({
    id: r.id,
    policy_no: r.policy_no,
    insurer: r.insurer ?? "—",
    client: r.clients?.name ?? "—",
    vertical: r.business_units ? `${r.business_units.code} · ${r.business_units.name}` : "—",
    product: r.product_lines?.name ?? "—",
    expiry_date: r.expiry_date,
    premium: Number(r.premium) || 0,
    brokerage_pct: Number(r.brokerage_pct) || 0,
    brokerage_amt: Number(r.brokerage_amt) || 0,
    status: r.status,
    renewal_status: r.renewal_status,
    renewal_probability: Number(r.renewal_probability) || 0,
  }));

  const sample = (rows ?? []).filter((r: any) => r.is_sample).length, imports = ["owner", "cfo", "finance"].includes(role);
  const { data: last } = imports ? await supabase.from("ledger_uploads").select("uploaded_at").eq("org_id", orgId).eq("data_type", "policy_list").order("uploaded_at", { ascending: false }).limit(1).maybeSingle() : { data: null };

  return (
    <>
      <PageHeader
        title="Renewal Radar"
        subtitle="Revenue at risk in the renewal portfolio, by probability of renewal, vertical and insurer."
      />
      {imports && <ImportPolicies sample={sample} last={last ? dayLabel(istDate((last as any).uploaded_at)) : null} />}
      <RenewalRadarClient policies={policies} isBH={role === "bh"} sample={sample > 0} />
    </>
  );
}
