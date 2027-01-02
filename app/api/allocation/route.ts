import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logAudit } from "@/lib/audit";
import { requireMember } from "@/lib/sales/data-cuts-access";
import { ALLOCATION_EDITORS, fyOf, misBegun, saveVolumes } from "@/lib/allocation/server";
import { ALL_COLUMNS, CATEGORY_LABEL, isDriver, poolProblem, RULES_START, type Pool as PoolInput, type Purpose as Book, type VolumeRow } from "@/lib/allocation/model";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Driver = z.string().refine(isDriver);
const Pool = z.object({
  name: z.string().trim().min(1).max(80), pool_pct: z.number().min(0).max(100),
  driver: Driver, driver2: Driver.nullable(), mix_pct: z.number().min(0).max(100),
  band_weights: z.array(z.number().min(0).max(1000)).length(5),
});
const Purpose = z.enum(["mis", "aop"]);
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("pools"), purpose: Purpose, category: z.enum(["mid", "support"]), active: z.boolean(), pools: z.array(Pool).min(1).max(30) }),
  z.object({
    action: z.literal("volumes"), purpose: Purpose,
    rows: z.array(z.object({ business_unit_id: z.string().uuid(), driver: z.string().refine((k) => ALL_COLUMNS.some((c) => c.key === k)), value: z.number().finite().min(0).max(1e15) })).min(1).max(3000),
  }),
]);

export async function POST(req: NextRequest) {
  const m = await requireMember(ALLOCATION_EDITORS);
  if (m.fail) return m.fail;
  const bad = (error: string) => NextResponse.json({ error }, { status: 400 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad("Some entries are incomplete. Check the pool names, percentages and volumes.");
  const b = parsed.data;
  const book = b.purpose === "mis" ? "MIS" : "AOP", begun = misBegun();
  if (b.purpose === "mis" && !begun) return bad(`The Latest Estimate and MIS Actual take these rules from ${RULES_START}. Until then they are set for the AOP.`);
  let summary: string;
  if (b.action === "pools") {
    const problem = poolProblem(b.pools as PoolInput[]);
    if (problem) return bad(`${problem}.`);
    // Until MIS begins with these rules it holds the same ones, not in use.
    const books: [Book, boolean][] = begun ? [[b.purpose, b.active]] : [["mis", false], ["aop", b.active]];
    for (const [p_purpose, p_active] of books) {
      const { error } = await m.supabase.rpc("fn_allocation_pools_save", { p_purpose, p_category: b.category, p_active, p_pools: b.pools });
      if (error) return bad(error.code === "P0001" ? error.message : "The cost pools could not be saved. Please try again.");
    }
    summary = `${book} ${CATEGORY_LABEL[b.category]} allocation saved: ${b.pools.length} pools, ${b.active ? "in use" : "not in use"}`;
  } else {
    const error = await saveVolumes(m.supabase, m.orgId, m.user.id, fyOf(b.purpose), b.rows as Omit<VolumeRow, "fiscal_year">[]);
    if (error) return bad(error);
    summary = `${book} driver volumes saved: ${b.rows.length} figures for ${fyOf(b.purpose)}`;
  }
  await logAudit(m.supabase, { orgId: m.orgId, user: m.user, role: m.role, action: `allocation.${b.action}`, entity: "allocation_rules", summary });
  revalidatePath("/", "layout"); // every P&L depends on this
  return NextResponse.json({ ok: true });
}
