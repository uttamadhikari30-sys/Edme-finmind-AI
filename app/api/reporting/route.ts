import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";
import { problemIn, type OwnGrouping } from "@/lib/groups";
import { rowsOf } from "@/lib/supabase/rows";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const id = z.string().uuid(), short = z.string().regex(/^[a-z0-9-]{1,40}$/), name = z.string().trim().min(1).max(60);
const Body = z.object({
  mds: z.array(z.object({ id, name: z.string().trim().min(1).max(120), user_id: id.nullable() })).max(200),
  units: z.record(id, id.nullable()),
  branches: z.record(id, id.nullable()),
  // Left out as long as the database cannot keep them.
  teams: z.record(id, id.nullable()).optional(),
  groupings: z.array(z.object({ id: short, name, groups: z.array(z.object({ id: short, name, units: z.array(id).max(500) })) })).optional(),
  new_branches: z.array(z.object({ name: z.string().trim().min(1).max(120), unit: id.nullable() })).max(100).optional(),
});

type Sent = {
  mds: { id: string; name: string; user_id: string | null }[]; units: Record<string, string | null>; branches: Record<string, string | null>;
  teams?: Record<string, string | null>; groupings?: OwnGrouping[]; new_branches?: { name: string; unit: string | null }[];
};

/** "North - Delhi" becomes NOR-DEL and "Agra" AGRA, with a number where that is taken. */
function branchCode(of: string, taken: Set<string>) {
  const words = of.toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean), base = words.length > 1 ? words.slice(0, 3).map((w) => w.slice(0, 3)).join("-") : (words[0] ?? "BRANCH").slice(0, 6);
  let code = base;
  for (let n = 2; taken.has(code); n++) code = `${base}${n}`;
  taken.add(code);
  return code;
}

/** Saves the Reporting Structure screen, all of it or none of it. */
export async function POST(req: NextRequest) {
  const supabase = createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Your session has ended. Please sign in again." }, { status: 401 });
  const { data: m } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (!["owner", "cfo"].includes((m as any)?.role)) return NextResponse.json({ error: "Only the Owner or CFO can change the reporting structure." }, { status: 403 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const at = parsed.error.issues[0]?.path[0];
    return NextResponse.json({ error: at === "mds" ? "Every Managing Director needs a name." : at === "new_branches" ? "Every new branch needs a name of up to 120 characters." : at === "groupings" ? "Every grouping and group needs a name of up to 60 characters." : "The structure could not be read. Please reload the page and try again." }, { status: 400 });
  }
  const { mds, units, branches, teams, groupings, new_branches } = parsed.data as Sent, wrong = groupings && problemIn(groupings);
  if (wrong) return NextResponse.json({ error: wrong }, { status: 400 });
  const logins = mds.map((d) => d.user_id).filter(Boolean);
  if (new Set(logins).size < logins.length) return NextResponse.json({ error: "Two Managing Directors have the same login." }, { status: 400 });

  let added: { name: string; code: string; unit: string | null }[] = [];
  if (new_branches?.length) {
    const now = rowsOf(await supabase.from("branches").select("name, code").eq("org_id", (m as any).org_id)), same = (t: string) => t.trim().toLowerCase();
    const names = new Set(now.map((b) => same(b.name))), codes = new Set(now.map((b) => String(b.code).toUpperCase()));
    for (const b of new_branches) {
      if (names.has(same(b.name))) return NextResponse.json({ error: `There is already a branch called ${b.name}.` }, { status: 400 });
      names.add(same(b.name));
    }
    added = new_branches.map((b) => ({ ...b, code: branchCode(b.name, codes) }));
  }

  const { error } = await supabase.rpc("fn_save_reporting", {
    p_org: (m as any).org_id, p_mds: mds, p_units: units, p_branches: branches,
    ...(teams && { p_teams: teams }), ...(groupings && { p_groupings: groupings }), ...(added.length > 0 && { p_new_branches: added }),
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 409 });
  await logAudit(supabase, {
    orgId: (m as any).org_id, user, role: (m as any).role, action: "org.reporting", entity: "managing_directors",
    summary: `Changed the reporting structure: ${mds.length} Managing Directors, ${Object.values(units).filter(Boolean).length} directors assigned${groupings?.length ? `, P&L groupings: ${groupings.map((g) => g.name).join(", ")}` : ""}${added.length ? `, new branches: ${added.map((b) => b.name).join(", ")}` : ""}`,
    metadata: { mds, units, branches, teams, groupings, new_branches: added },
  });
  return NextResponse.json({ ok: true });
}
