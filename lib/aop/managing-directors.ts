/** Who reports to which Managing Director. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { rowsOf } from "@/lib/supabase/rows";
import { readOwn, type OwnGrouping, type Team } from "@/lib/groups";
import { loadOwnGroupings } from "@/lib/groups-load";

export type ManagingDirector = { id: string; name: string; user_id: string | null };
export type Reporting = { mds: ManagingDirector[]; units: { id: string; code: string; name: string; md: string | null; /** Its team in the main business. */ team: string | null; /** The login of its head. */ head: string | null }[]; branches: { id: string; name: string; unit: string | null }[] };
/** All that Reporting Structure shows. */
export type ReportingSetup = Reporting & { teams: Team[]; groupings: OwnGrouping[]; /** The database can keep businesses, groupings and new branches (030). */ ready: boolean };

/** The verticals reporting to this person; null when they are not a Managing Director. */
export async function teamOf(supabase: SupabaseClient, orgId: string, userId: string): Promise<string[] | null> {
  const { data: md, error } = await supabase.from("managing_directors").select("id").eq("org_id", orgId).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!md) return null;
  return rowsOf(await supabase.from("business_units").select("id").eq("org_id", orgId).eq("is_active", true).eq("managing_director_id", md.id)).map((b) => b.id);
}

export async function loadReporting(supabase: SupabaseClient, orgId: string): Promise<Reporting> {
  const [mds, units, branches] = await Promise.all([
    supabase.from("managing_directors").select("id, name, user_id").eq("org_id", orgId).order("name"),
    supabase.from("business_units").select("id, code, name, managing_director_id, reporting_unit_id, manager_user_id").eq("org_id", orgId).eq("is_active", true).order("name"),
    supabase.from("branches").select("id, name, business_unit_id").eq("org_id", orgId).order("name"),
  ]);
  return {
    mds: rowsOf(mds),
    units: rowsOf(units).map((b) => ({ id: b.id, code: b.code, name: b.name, md: b.managing_director_id ?? null, team: b.reporting_unit_id ?? null, head: b.manager_user_id ?? null })),
    branches: rowsOf(branches).map((b) => ({ id: b.id, name: b.name, unit: b.business_unit_id ?? null })),
  };
}

export async function loadReportingSetup(supabase: SupabaseClient, orgId: string): Promise<ReportingSetup> {
  const [reporting, teams, all, own] = await Promise.all([
    loadReporting(supabase, orgId),
    supabase.from("reporting_units").select("id, layer, code, name").eq("org_id", orgId).order("sort_order"),
    supabase.from("business_units").select("id").eq("org_id", orgId), // with those no longer active: past months still count in their group
    loadOwnGroupings(supabase, orgId),
  ]);
  return { ...reporting, teams: rowsOf(teams), groupings: readOwn(own.own, new Set(rowsOf(all).map((u) => u.id))), ready: own.ready };
}
