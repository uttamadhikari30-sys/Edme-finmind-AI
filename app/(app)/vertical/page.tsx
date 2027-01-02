import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import VerticalMatrixClient from "@/components/vertical/vertical-matrix-client";
import { myVerticals } from "@/lib/own-vertical";
import NoMonthYet from "@/components/ui/no-month-yet";
import NoVertical from "@/components/ui/no-vertical";
import { loadPerformance } from "@/lib/performance";
import { isOf, rowsOf } from "@/lib/supabase/rows";
import { unassigned } from "@/lib/unassigned";
import { loadTiers } from "@/lib/vpb/tiers";

export const dynamic = "force-dynamic";

export default async function VerticalPage() {
  await requireUser();
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: membership, error } = (await supabase
    .from("org_members")
    .select("org_id, role")
    .eq("user_id", user?.id ?? "")
    .limit(1)
    .maybeSingle()) as { data: { org_id: string; role: string } | null; error: any };
  if (error) throw error;
  if (!membership) return null;
  const orgId = membership.org_id;
  const role = membership.role;

  const mine = role === "bh" && user ? await myVerticals(supabase, orgId, user.id) : null;
  if (mine && !mine.ids.length) return <NoVertical />;

  const [unitsQ, { data: members }, companiesQ, perf, tiers] = await Promise.all([
    supabase
      .from("business_units")
      .select("id, code, name, manager_user_id, company_id")
      .eq("org_id", orgId)
      .order("code"),
    supabase
      .from("v_org_members_with_email")
      .select("user_id, full_name, email, role"),
    supabase
      .from("companies")
      .select("id, name, short_code, is_active, sort_order")
      .eq("org_id", orgId)
      .eq("is_active", true)
      .order("sort_order"),
    loadPerformance(supabase, orgId),
    loadTiers(supabase, orgId),
  ]);

  if (!perf.months) return <NoMonthYet title="Vertical Performance" subtitle={`Revenue, EBITDA and variable pay, ${perf.fy}`} body="Performance is measured on the months that have their revenue and cost posted." />;

  const verticals = rowsOf(unitsQ).map((b) => {
    const manager = (members ?? []).find((m: any) => m.user_id === b.manager_user_id);
    return {
      id: b.id,
      code: b.code,
      name: b.name,
      company_id: b.company_id ?? null,
      headName: manager?.full_name ?? `${b.name} Lead`,
      ...perf.of(b.id),
    };
  });

  const shownVerticals = verticals.filter((v) => isOf(mine?.only, v.id));

  return (
    <>
      <PageHeader
        title="Vertical Performance"
        subtitle={
          mine
            ? `Revenue, EBITDA and variable pay of ${mine.your}`
            : "Revenue, EBITDA and variable pay by Business Head"
        }
      />
      <VerticalMatrixClient
        verticals={shownVerticals}
        rest={mine ? null : unassigned(perf, verticals.map((v) => v.id))}
        companies={mine && !mine.one ? [] : rowsOf(companiesQ)}
        tiers={tiers}
        currentPeriodLabel={perf.label}
        monthsElapsed={perf.months}
        scoped={!!mine?.one}
      />
    </>
  );
}
