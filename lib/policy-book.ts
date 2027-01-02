import type { SupabaseClient } from "@supabase/supabase-js";
import type { Book } from "@/lib/dashboard-year";
import { fyFor } from "@/lib/dept-costs/model";
import { loadSalesData } from "@/lib/sales/policy-rollups";
import { isOf, type Only } from "@/lib/supabase/rows";

/** The policy book, added up by vertical, month, line of business and state. */
export async function loadBook(supabase: SupabaseClient, orgId: string, only?: Only): Promise<{ rows: Book; label: string }> {
  try {
    const { rows, productLines, label } = await loadSalesData(supabase, orgId);
    const name = new Map(productLines.map((p) => [p.id, p.name])), by = new Map<string, Book[number]>(), april = Number(fyFor(0).slice(3, 7));
    for (const r of rows) {
      if (r.window !== "current" || !r.business_unit_id || !isOf(only, r.business_unit_id)) continue;
      const [y, m] = (r.month ?? "").split("-").map(Number), i = m ? (y - april) * 12 + m - 4 : -1;
      const b = { unit: r.business_unit_id, month: i >= 0 && i < 12 ? i : null, product: name.get(r.product_line_id ?? "") ?? null, state: r.state, revenue: 0 }, k = `${b.unit}|${b.month}|${b.product}|${b.state}`;
      if (!by.has(k)) by.set(k, b);
      by.get(k)!.revenue += r.brokerage;
    }
    return { rows: [...by.values()].map((b) => ({ ...b, revenue: Math.round(b.revenue) })), label };
  } catch (e) {
    console.error("policy book", e);
    return { rows: [], label: "the last 12 months" }; // the policy book is optional
  }
}
