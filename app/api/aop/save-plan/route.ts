import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { fetchAll } from "@/lib/supabase/fetch-all";
import { IN_REVIEW } from "@/lib/aop/status";
import { logAudit } from "@/lib/audit";
import { ownVertical } from "@/lib/own-vertical";
import { replaceRows } from "@/lib/replace-rows";
import { committedBrokerage } from "@/lib/aop/economics";
import { NEW, sameName, type PlanLine } from "@/lib/aop/plan-line";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MONEY = ["last_year_premium", "ytd_actual", "est_dec", "est_jan", "est_feb", "est_mar", "planned_premium"] as const;
const no = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** POST { fiscal_year, business_unit_id?, lines }: saves a vertical's client plan, in place of the one
 *  saved before. A client marked "new:" is added to the vertical's client list first; `ids` in the
 *  answer says which client each became. */
export async function POST(req: NextRequest) {
  const supabase = createClient(), { data: { user } } = await supabase.auth.getUser();
  if (!user) return no("Your session has ended. Please sign in again.", 401);
  const { data: member } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (!member) return no("Your account is not linked to an organisation.", 403);
  const orgId = (member as any).org_id as string, role = ((member as any).role as string)?.toLowerCase();

  const body = (await req.json().catch(() => ({}))) as { fiscal_year?: string; business_unit_id?: string; lines?: PlanLine[] };
  const fy = body.fiscal_year?.trim(), lines = body.lines;
  if (!fy || !/^FY \d{4}-\d{2}$/.test(fy) || !Array.isArray(lines)) return no("The plan could not be read. Please refresh the page and try again.");
  if (lines.length > 2000) return no("A plan can hold up to 2,000 lines.");

  // The Business Head owns the plan, and the owner may correct any vertical's. Everyone else reads.
  let unit = body.business_unit_id ?? null;
  if (role === "bh") {
    unit = (await ownVertical(supabase, orgId, user.id))?.id ?? null;
    if (!unit) return no("No vertical has been assigned to you.", 403);
  } else if (role !== "owner") return no("You have view-only access to this vertical's plan.", 403);
  if (!unit) return no("Choose a vertical.");

  const [sub, ver, products] = await Promise.all([
    supabase.from("aop_submissions").select("status").eq("org_id", orgId).eq("business_unit_id", unit).eq("fiscal_year", fy).maybeSingle(),
    supabase.from("aop_versions").select("id, status").eq("org_id", orgId).eq("fiscal_year", fy).maybeSingle(),
    supabase.from("product_lines").select("id").eq("org_id", orgId),
  ]);
  if (sub.error || ver.error || products.error) return no("The plan could not be saved. Please try again.", 500);
  if (IN_REVIEW.includes((sub.data as any)?.status)) return no("This plan is in review or approved, so it is locked. It opens again when it is returned for revision.", 409);
  if (["frozen", "approved"].includes((ver.data as any)?.status)) return no(`The ${fy} AOP is locked.`, 409);

  // Check every line before anything is written.
  const known = new Set((products.data ?? []).map((p: any) => p.id)), seen = new Set<string>(), fresh = new Map<string, string>(), clean: PlanLine[] = [];
  for (const l of lines) {
    const id = l?.client_id ?? null, name = typeof id === "string" && id.startsWith(NEW) ? id.slice(NEW.length).replace(/\s+/g, " ").trim() : null, who = name || String(l?.client ?? "A client");
    if (!l || !known.has(l.product_line_id)) return no(`${who} has no product. Please choose one.`);
    if (name !== null && (!name || name.length > 200)) return no("Enter a client name of up to 200 characters.");
    if (name === null && id !== null && !/^[0-9a-f-]{36}$/i.test(id)) return no("The plan could not be read. Please refresh the page and try again.");
    const out = { ...l, client_id: name === null ? id : NEW + sameName(name), basis: l.basis === "new" ? "new" : "renewal" } as PlanLine;
    for (const k of MONEY) {
      const v = Number(l[k]) || 0;
      if (v < 0 || v > 1e12) return no(`Check the premium of ${who}. It must be between ₹0 and ₹1,00,000 Cr.`);
      out[k] = Math.round(v * 100) / 100;
    }
    for (const [k, min, what] of [["brokerage_pct", 0, "brokerage"], ["irdai_pct", -100, "consultation paper"], ["conversion_pct", 0, "conversion"]] as const) {
      const v = Number(l[k]);
      if (!Number.isFinite(v) || v < min || v > 100) return no(`Check the ${what} percentage of ${who}.`);
      out[k] = v;
    }
    if (out.basis === "renewal") out.conversion_pct = 100;
    if (name !== null) fresh.set(NEW + sameName(name), name);
    const key = `${out.client_id}|${out.product_line_id}`;
    if (seen.has(key)) return no(`${who} is in the plan twice for the same product. Please keep one line.`);
    seen.add(key); clean.push(out);
  }

  // New clients join the vertical's client list. One that is there already is used as it is.
  const ids = new Map<string, string>();
  if (fresh.size) {
    let have: { id: string; name: string }[];
    try { have = await fetchAll<any>((a, b) => supabase.from("clients").select("id, name").eq("org_id", orgId).eq("business_unit_id", unit).order("id").range(a, b)); } catch { return no("The client list could not be read. Please try again.", 500); }
    const byName = new Map(have.reverse().map((c) => [NEW + sameName(c.name), c.id])), missing = [...fresh].filter(([k]) => !byName.has(k));
    if (missing.length) {
      const { data, error } = await supabase.from("clients").insert(missing.map(([, name]) => ({ org_id: orgId, business_unit_id: unit, name, status: "new" }))).select("id, name");
      if (error || data?.length !== missing.length) return no("The new clients could not be added, so the plan was not saved. Please try again.", 500);
      data.forEach((c: any) => byName.set(NEW + sameName(c.name), c.id));
      await logAudit(supabase, { orgId, user, role, action: "client.add", entity: "clients", summary: `Added ${missing.length} ${missing.length === 1 ? "client" : "clients"} to the client list from the ${fy} AOP`, metadata: { business_unit_id: unit, names: missing.map(([, name]) => name).slice(0, 50) } });
    }
    for (const k of fresh.keys()) ids.set(k, byName.get(k)!);
    const twice = clean.find((l) => ids.has(String(l.client_id)) && seen.has(`${ids.get(String(l.client_id))}|${l.product_line_id}`));
    if (twice) return no(`${twice.client} is in the plan twice for the same product. Please keep one line.`);
  }

  let version = (ver.data as any)?.id as string | undefined;
  if (!version) {
    const { data, error } = await supabase.from("aop_versions").insert({ org_id: orgId, fiscal_year: fy, status: "draft" }).select("id").single();
    if (error) return no("The plan could not be saved. Please try again.", 500);
    version = (data as any).id;
  }

  const rows = clean.map((l) => ({
    org_id: orgId, aop_version_id: version, fiscal_year: fy, business_unit_id: unit, client_id: ids.get(String(l.client_id)) ?? l.client_id, product_line_id: l.product_line_id, basis: l.basis,
    last_year_premium: l.last_year_premium, ytd_actual: l.ytd_actual, est_dec: l.est_dec, est_jan: l.est_jan, est_feb: l.est_feb, est_mar: l.est_mar, estimate_4mo: l.est_dec + l.est_jan + l.est_feb + l.est_mar,
    planned_premium: l.planned_premium, brokerage_pct: l.brokerage_pct, irdai_pct: l.irdai_pct, conversion_pct: l.conversion_pct, included: true,
  }));
  const failed = await replaceRows(supabase, "aop_plan_lines", (q) => q.eq("org_id", orgId).eq("business_unit_id", unit).eq("fiscal_year", fy), rows);
  if (failed) { console.error("aop.save_plan", failed); return no("The plan was not saved. The one saved before is unchanged. Please try again.", 500); }

  const brokerage = rows.reduce((t, r) => t + committedBrokerage(r), 0);
  await logAudit(supabase, { orgId, user, role, action: "aop.save_plan", entity: "aop_plan_lines", summary: `Saved AOP revenue plan (${rows.length} lines) for ${fy}`, metadata: { fiscal_year: fy, business_unit_id: unit, lines: rows.length, planned_brokerage: brokerage } });
  return NextResponse.json({ ok: true, lines: rows.length, planned_brokerage: brokerage, ids: Object.fromEntries(ids) });
}
