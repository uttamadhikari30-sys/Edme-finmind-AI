/** Server-side reads for department costs. Row security decides what comes back:
 *  a department login receives its own department, a head the ones they approve. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { fyFor, type Actor, type Sheet, type StoredLine, type Vertical } from "@/lib/dept-costs/model";

export async function getActor(supabase: SupabaseClient): Promise<(Actor & { orgId: string; person: string }) | null> {
  const { data } = await supabase.rpc("fn_dept_actor");
  const rows = (data as any[]) ?? [];
  const a = rows[0];
  if (!a) return null;
  const departments = rows.map((r) => r.department).filter(Boolean);
  return { kind: a.kind, department: departments.length === 1 ? departments[0] : null, departments, orgId: a.org_id, person: a.person ?? "" };
}

export async function loadVerticals(supabase: SupabaseClient): Promise<Vertical[]> {
  const { data } = await supabase.rpc("fn_dept_verticals");
  return ((data as any[]) ?? []).map((v) => ({ id: v.id, name: v.name }));
}

export async function loadLines(supabase: SupabaseClient, orgId: string, years: string[]): Promise<StoredLine[]> {
  const rows = await fetchAll((from, to) =>
    supabase
      .from("dept_cost_lines")
      .select("id, department, fiscal_year, vendor_name, expense_head, amount_inr, allocation, business_unit_id, remarks")
      .eq("org_id", orgId)
      .in("fiscal_year", years)
      .order("department")
      .order("sort")
      .order("id")
      .range(from, to)
  );
  return ((rows as any[]) ?? []).map(({ id: _id, ...r }) => ({ ...r, amount_inr: Number(r.amount_inr) }));
}

export async function loadDeptCosts(supabase: SupabaseClient, orgId: string) {
  const years = [fyFor(-1), fyFor(0), fyFor(1)];
  const [lines, verticals, { data: sheets }] = await Promise.all([
    loadLines(supabase, orgId, years),
    loadVerticals(supabase),
    supabase.from("dept_cost_sheets").select("*").eq("org_id", orgId).in("fiscal_year", years),
  ]);
  return { lines, verticals, sheets: ((sheets as any[]) ?? []) as Sheet[] };
}

/** Database messages are written for people; anything else gets a plain fallback. */
export function plainError(e: { code?: string; message: string }): string {
  return e.code === "P0001" ? e.message : "This could not be saved. Check the lines and try again.";
}
