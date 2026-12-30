import type { SupabaseClient } from "@supabase/supabase-js";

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
