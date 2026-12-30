/** Validates and saves sales-head setup (team, RMs, CTC, reward). Server-side;
 *  shared by the on-screen form and the Excel upload. */
import type { SupabaseClient } from "@supabase/supabase-js";
import { loadCostConfig } from "@/lib/pl/cost-config";
import { headRevenue } from "@/lib/sales/data-cuts-loader";
import { rowsOf } from "@/lib/supabase/rows";
import type { Basis } from "@/lib/sales/data-cuts";

/** ctc in ₹ lakh per RM a year, reward in ₹ Cr. null = blank. */
export type SetupValues = { rm: number | null; ctc: number | null; reward: number | null };
export type SetupRow = { code: string; unit: string | null; mis: SetupValues; aop: SetupValues; confirmed: boolean };

export const SETUP_EDITORS = ["owner", "cfo", "finance"];
const same = (a: number | null, b: number | null, dp: number) => (a === null || b === null ? a === b : a.toFixed(dp) === b.toFixed(dp));

export async function applySetup(
  supabase: SupabaseClient, orgId: string, userId: string, rows: SetupRow[]
): Promise<{ error?: string; teams: number; inputs: number }> {
  const [bus, units, inputs, cost] = await Promise.all([
    supabase.from("business_units").select("id, code, name, reporting_unit_id").eq("org_id", orgId),
    supabase.from("reporting_units").select("id, code").eq("org_id", orgId),
    supabase.from("productivity_inputs").select("*").eq("org_id", orgId),
    loadCostConfig(supabase, orgId),
  ]);
  const byCode = new Map(rowsOf(bus).map((b) => [b.code, b])), cur = rowsOf(inputs);
  const unitId = new Map(rowsOf(units).map((u) => [u.code, u.id as string]));

  const teamChanges: { id: string; name: string; unit: string | null }[] = [];
  const writes: any[] = [];
  for (const r of rows) {
    const bu = byCode.get(r.code);
    if (!bu) return { error: `Sales head code "${r.code}" was not found.`, teams: 0, inputs: 0 };
    if (r.unit && !unitId.has(r.unit)) return { error: `Team "${r.unit}" for ${bu.name} was not found.`, teams: 0, inputs: 0 };
    const unit = r.unit ? unitId.get(r.unit)! : null;
    if (unit !== (bu.reporting_unit_id ?? null)) teamChanges.push({ id: bu.id, name: bu.name, unit });
    const revenueOf = headRevenue(cost, bu.id);

    for (const basis of ["mis", "aop"] as Basis[]) {
      const v = r[basis];
      for (const [label, n] of [["RM count", v.rm], ["average CTC", v.ctc], ["reward", v.reward]] as const)
        if (n !== null && (!Number.isFinite(n) || n < 0)) return { error: `${bu.name}: ${label} must be zero or more.`, teams: 0, inputs: 0 };
      const revenue = revenueOf[basis];
      if (v.reward !== null && revenue > 0 && v.reward * 1e7 > revenue)
        return { error: `${bu.name}: the ${basis.toUpperCase()} reward is more than the sales head's ${basis === "mis" ? "revenue to date" : "AOP revenue"}. Reward is part of revenue.`, teams: 0, inputs: 0 };

      const old = cur.find((x) => x.basis === basis && x.business_unit_id === bu.id);
      const n = (x: any, div: number) => (x === null || x === undefined ? null : Number(x) / div);
      const unchanged = !!old && same(n(old.rm_count, 1), v.rm, 1) && same(n(old.avg_ctc, 1e5), v.ctc, 1) && same(n(old.reward_amt, 1e7), v.reward, 2);
      if (unchanged && !(r.confirmed && old.is_demo)) continue;
      if (!old && v.rm === null && v.ctc === null && v.reward === null) continue;
      writes.push({
        org_id: orgId, basis, business_unit_id: bu.id,
        // Keep the stored precision when only the confirmation changes.
        rm_count: unchanged ? old.rm_count : v.rm,
        avg_ctc: unchanged ? old.avg_ctc : v.ctc === null ? null : Math.round(v.ctc * 1e5),
        reward_amt: unchanged ? old.reward_amt : v.reward === null ? null : Math.round(v.reward * 1e7),
        is_demo: false, updated_at: new Date().toISOString(), updated_by: userId,
      });
    }
  }

  if (writes.length) {
    const { error } = await supabase.from("productivity_inputs").upsert(writes, { onConflict: "org_id,basis,business_unit_id" });
    if (error) { console.error("data cuts setup", error); return { error: "The changes could not be saved. Please try again.", teams: 0, inputs: 0 }; }
  }
  for (const [i, t] of teamChanges.entries()) {
    const { data, error } = await supabase.from("business_units").update({ reporting_unit_id: t.unit }).eq("id", t.id).eq("org_id", orgId).select("id");
    if (error || !data?.length) {
      if (error) console.error("data cuts team", error);
      return { error: `${t.name} could not be moved to the new team${error ? "" : ": your access does not allow it"}. ${i || writes.length ? "The changes before this one were saved." : "Nothing was changed."}`, teams: i, inputs: writes.length };
    }
  }
  return { teams: teamChanges.length, inputs: writes.length };
}
