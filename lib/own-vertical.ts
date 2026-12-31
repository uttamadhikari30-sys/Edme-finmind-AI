import type { SupabaseClient } from "@supabase/supabase-js";
import type { Only } from "@/lib/supabase/rows";

export type OwnVertical = { id: string; code: string; name: string };

/** The vertical a Business Head runs (the first by code if there are several).
 *  null means none is assigned: show <NoVertical />, never the company's figures. */
export async function ownVertical(supabase: SupabaseClient, orgId: string, userId: string): Promise<OwnVertical | null> {
  const { data, error } = await supabase
    .from("business_units")
    .select("id, code, name")
    .eq("org_id", orgId)
    .eq("manager_user_id", userId)
    .order("is_active", { ascending: false })
    .order("code")
    .limit(1);
  if (error) throw error;
  return (data?.[0] as OwnVertical) ?? null;
}

/** What a Business Head login may see: the vertical they run, and for a Managing Director every vertical that reports to
 *  them as well. Planning and estimating a vertical stays with its own head. */
export type Mine = {
  units: OwnVertical[]; ids: string[];
  /** What a read is limited to. */ only: Only;
  /** One vertical: the page is about that one, and there is none to choose. */ one: boolean;
  /** The vertical they run. */ own: OwnVertical | null;
  /** The Managing Director's name, when this login is one. */ md: string | null;
  /** In a sentence: "your vertical". */ your: string;
};
export async function myVerticals(supabase: SupabaseClient, orgId: string, userId: string): Promise<Mine> {
  const [own, md] = await Promise.all([
    ownVertical(supabase, orgId, userId),
    supabase.from("managing_directors").select("name").eq("org_id", orgId).eq("user_id", userId).maybeSingle(),
  ]);
  if (md.error) throw md.error;
  let units = own ? [own] : [];
  if (md.data) {
    const all = await supabase.rpc("fn_my_verticals");
    // A database without it (031) lets them read the vertical they run, and that is what they are shown.
    if (all.error && all.error.code !== "PGRST202") throw all.error;
    if (all.data?.length) units = (all.data as OwnVertical[]).map(({ id, code, name }) => ({ id, code, name }));
  }
  const ids = units.map((u) => u.id), one = ids.length === 1;
  return { units, ids, only: one ? ids[0] : ids, one, own, md: md.data?.name ?? null, your: one ? "your vertical" : "your verticals" };
}
