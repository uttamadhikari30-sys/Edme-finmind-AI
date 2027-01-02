import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logAudit } from "@/lib/audit";
import { requireMember } from "@/lib/sales/data-cuts-access";
import { ALLOCATION_EDITORS, fyOf, misBegun, saveVolumes } from "@/lib/allocation/server";
import { ALL_COLUMNS, BOOKED, CATEGORY_LABEL, hasRule, inWords, isDriver, PARTS, ruleProblem, RULES_START, toTable, wayFrom, wayName, type Pool as PoolInput, type Purpose as Book, type VolumeRow } from "@/lib/allocation/model";
import { loadSharing } from "@/lib/allocation/sharing";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Driver = z.string().refine((d) => d === BOOKED || isDriver(d));
const Pool = z.object({
  name: z.string().trim().min(1).max(64), part: z.enum(["pay", "other"]).nullable(), pool_pct: z.number().min(0).max(100),
  driver: Driver, driver2: Driver.nullable(), mix_pct: z.number().min(0).max(100),
  band_weights: z.array(z.number().min(0).max(1000)).length(5),
});
const Purpose = z.enum(["mis", "aop"]);
const Body = z.discriminatedUnion("action", [
  // The rule of one office, or of both at once.
  z.object({ action: z.literal("pools"), purpose: Purpose, rules: z.array(z.object({ category: z.enum(["mid", "support"]), active: z.boolean(), pools: z.array(Pool).min(1).max(30) })).min(1).max(2) }),
  z.object({
    action: z.literal("volumes"), purpose: Purpose,
    rows: z.array(z.object({ business_unit_id: z.string().uuid(), driver: z.string().refine((k) => ALL_COLUMNS.some((c) => c.key === k)), value: z.number().finite().min(0).max(1e15) })).min(1).max(3000),
  }),
]);

/** GET ?purpose=aop|mis: all that is needed to choose how shared cost is divided, for the cost pages. */
export async function GET(req: NextRequest) {
  const m = await requireMember([...ALLOCATION_EDITORS, "ceo"]);
  if (m.fail) return m.fail;
  try {
    const { volumes: _, ...d } = await loadSharing(m.supabase, m.orgId, m.role, req.nextUrl.searchParams.get("purpose") === "mis" && misBegun() ? "mis" : "aop");
    return NextResponse.json(d, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[allocation]", e);
    return NextResponse.json({ error: "The figures could not be read. Please try again." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const m = await requireMember(ALLOCATION_EDITORS);
  if (m.fail) return m.fail;
  const bad = (error: string) => NextResponse.json({ error }, { status: 400 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return bad("Some entries are incomplete. Check the drivers, percentages and volumes.");
  const b = parsed.data;
  const book = b.purpose === "mis" ? "MIS" : "AOP", begun = misBegun();
  if (b.purpose === "mis" && !begun) return bad(`The Latest Estimate and MIS Actual take these rules from ${RULES_START}. Until then they are set for the AOP.`);
  let summary: string;
  if (b.action === "pools") {
    const rules = b.rules as { category: "mid" | "support"; active: boolean; pools: PoolInput[] }[], saved: string[] = [];
    for (const r of rules) { const problem = ruleProblem(r.pools); if (problem) return bad(rules.length > 1 ? `${CATEGORY_LABEL[r.category]}: ${problem}.` : `${problem}.`); }
    for (const r of rules) {
      // Until MIS begins with these rules it holds the same ones, not in use.
      const books: [Book, boolean][] = begun ? [[b.purpose, r.active]] : [["mis", false], ["aop", r.active]];
      for (const [p_purpose, p_active] of books) {
        const { error } = await m.supabase.rpc("fn_allocation_pools_save", { p_purpose, p_category: r.category, p_active, p_pools: toTable(r.pools) });
        if (error) { revalidatePath("/", "layout"); return bad(`${error.code === "P0001" ? error.message : `The rule of ${CATEGORY_LABEL[r.category]} could not be saved. Please try again.`}${saved.length ? ` The rule of ${saved.join(" and ")} is saved.` : ""}`); }
      }
      saved.push(CATEGORY_LABEL[r.category]);
    }
    const words = (r: (typeof rules)[number]) => {
      const by = Object.fromEntries(PARTS.flatMap((part) => { const way = wayFrom(r.pools.filter((p) => !p.part || p.part === part)); return hasRule(way) ? [[part, wayName(way)]] : []; }));
      return `${CATEGORY_LABEL[r.category]} ${Object.keys(by).length ? `by ${inWords(by)}, ${r.active ? "in use" : "not in use"}` : "without a rule"}`;
    };
    summary = `${book} ${fyOf(b.purpose)}: ${rules.map(words).join("; ")}`;
  } else {
    const error = await saveVolumes(m.supabase, m.orgId, m.user.id, fyOf(b.purpose), b.rows as Omit<VolumeRow, "fiscal_year">[]);
    if (error) return bad(error);
    summary = `${book} driver volumes saved: ${b.rows.length} figures for ${fyOf(b.purpose)}`;
  }
  await logAudit(m.supabase, { orgId: m.orgId, user: m.user, role: m.role, action: `allocation.${b.action}`, entity: "allocation_rules", summary });
  revalidatePath("/", "layout"); // every P&L depends on this
  return NextResponse.json({ ok: true });
}
