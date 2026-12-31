/** Reads the structure of the company. Server side. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { rowsOf } from "@/lib/supabase/rows";
import { partOf, structureFrom, type Structure } from "@/lib/groups";
import type { Mine } from "@/lib/own-vertical";

/** The company's own groupings as saved. `ready` is false until the database can keep them. */
export async function loadOwnGroupings(supabase: SupabaseClient, orgId: string): Promise<{ own: unknown; ready: boolean }> {
  const { data, error } = await supabase.from("vertical_groupings").select("groupings").eq("org_id", orgId).maybeSingle();
  if (error && !["42P01", "PGRST205"].includes(error.code)) throw error;
  return { own: data?.groupings ?? [], ready: !error };
}

export async function loadStructure(supabase: SupabaseClient, orgId: string): Promise<Structure> {
  const [units, teams, mds, companies, branches, own] = await Promise.all([
    supabase.from("business_units").select("id, code, name, company_id, reporting_unit_id, managing_director_id").eq("org_id", orgId).order("code"),
    supabase.from("reporting_units").select("id, layer, code, name").eq("org_id", orgId).order("sort_order"),
    supabase.from("managing_directors").select("id, name").eq("org_id", orgId).order("name"),
    supabase.from("companies").select("id, name").eq("org_id", orgId).eq("is_active", true).order("sort_order"),
    supabase.from("branches").select("name, business_unit_id").eq("org_id", orgId).not("business_unit_id", "is", null).order("name"),
    loadOwnGroupings(supabase, orgId),
  ]);
  return structureFrom({ units: rowsOf(units), teams: rowsOf(teams), mds: rowsOf(mds), companies: rowsOf(companies), branches: rowsOf(branches), own: own.own });
}

/** The structure as a login may see it. `mine`: a Business Head login. One vertical has no structure. */
export async function loadStructureFor(supabase: SupabaseClient, orgId: string, mine: Mine | null): Promise<Structure | undefined> {
  if (!mine) return loadStructure(supabase, orgId);
  return mine.md && mine.ids.length > 1 ? partOf(await loadStructure(supabase, orgId), mine.ids, mine.md) : undefined;
}
