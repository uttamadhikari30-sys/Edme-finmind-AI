/** Who reports to which Managing Director. Every read here gives an empty answer
 *  until migration 022 is applied, so the rest of the app carries on as before. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { rowsOf } from "@/lib/supabase/rows";

export type ManagingDirector = { id: string; name: string; user_id: string | null };
export type Reporting = { ready: boolean; mds: ManagingDirector[]; units: { id: string; code: string; name: string; md: string | null }[]; branches: { id: string; name: string; unit: string | null }[] };

/** The verticals reporting to this person; null when they are not a Managing Director. */
export async function teamOf(supabase: SupabaseClient, orgId: string, userId: string): Promise<string[] | null> {
  const { data: md, error } = await supabase.from("managing_directors").select("id").eq("org_id", orgId).eq("user_id", userId).maybeSingle();
  if (error || !md) return null;
  return rowsOf(await supabase.from("business_units").select("id").eq("org_id", orgId).eq("is_active", true).eq("managing_director_id", md.id)).map((b) => b.id);
}

export async function loadReporting(supabase: SupabaseClient, orgId: string): Promise<Reporting> {
  const [mds, units, branches] = await Promise.all([
    supabase.from("managing_directors").select("id, name, user_id").eq("org_id", orgId).order("name"),
    supabase.from("business_units").select("*").eq("org_id", orgId).eq("is_active", true).order("name"),
    supabase.from("branches").select("*").eq("org_id", orgId).order("name"),
  ]);
  if (units.error) throw units.error;
  if (branches.error) throw branches.error;
  return {
    ready: !mds.error,
    mds: (mds.data as any[]) ?? [],
    units: (units.data as any[]).map((b) => ({ id: b.id, code: b.code, name: b.name, md: b.managing_director_id ?? null })),
    branches: (branches.data as any[]).map((b) => ({ id: b.id, name: b.name, unit: b.business_unit_id ?? null })),
  };
}
