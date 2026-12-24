import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";

/** Swap a set of saved rows for new ones without ever being left with neither:
 *  the new rows go in first, and the old ones are removed only after that worked.
 *  Returns an error message, or null when it is done. */
export async function replaceRows(supabase: SupabaseClient, table: string, scope: (q: any) => any, rows: any[]): Promise<string | null> {
  let old: string[];
  try {
    old = (await fetchAll<any>((a, b) => scope(supabase.from(table).select("id")).order("id").range(a, b))).map((r) => r.id);
  } catch (e: any) {
    return e?.message ?? "The saved lines could not be read.";
  }
  const drop = async (ids: string[]) => {
    for (let i = 0; i < ids.length; i += 200) {
      const part = ids.slice(i, i + 200);
      const { data, error } = await supabase.from(table).delete().in("id", part).select("id");
      if (error || data?.length !== part.length) return error?.message ?? "Some earlier lines could not be replaced.";
    }
    return null;
  };
  let added: string[] = [];
  if (rows.length) {
    const { data, error } = await supabase.from(table).insert(rows).select("id");
    if (error) return error.message;
    added = (data ?? []).map((r: any) => r.id);
  }
  const failed = await drop(old);
  if (failed) await drop(added);
  return failed;
}
