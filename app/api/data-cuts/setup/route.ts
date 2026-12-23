import { NextRequest, NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logAudit } from "@/lib/audit";
import { requireMember } from "@/lib/sales/data-cuts-access";
import { applySetup, SETUP_EDITORS, type SetupRow } from "@/lib/sales/data-cuts-setup";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const num = z.number().finite().min(0).nullable();
const values = z.object({ rm: num, ctc: num, reward: num });
const body = z.object({
  rows: z.array(z.object({ code: z.string().min(1), unit: z.string().nullable(), mis: values, aop: values, confirmed: z.boolean() })).min(1).max(500),
});

export async function POST(req: NextRequest) {
  const m = await requireMember(SETUP_EDITORS);
  if (m.fail) return m.fail;
  const parsed = body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Some values are not valid numbers." }, { status: 400 });
  const res = await applySetup(m.supabase, m.orgId, m.user.id, parsed.data.rows as SetupRow[]);
  if (res.teams || res.inputs) {
    await logAudit(m.supabase, { orgId: m.orgId, user: m.user, role: m.role, action: "data_cuts.setup", entity: "productivity_inputs", summary: `Updated ${res.teams} team assignments and ${res.inputs} RM/CTC/reward records` });
    ["/data-cuts", "/sales-team-mis", "/sales-team-aop"].forEach((p) => revalidatePath(p));
  }
  return NextResponse.json(res, { status: res.error ? 400 : 200 });
}
