import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import PlBuilderClient from "@/components/pl/pl-builder-client";
import { loadBuilder } from "@/lib/pl/group-load";
import { myVerticals } from "@/lib/own-vertical";

export const dynamic = "force-dynamic";

export default async function PlBuilderPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const user = await requireUser();
  const supabase = createClient();
  const { data: m, error: unread } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (unread) throw unread;
  if (!m) return null;
  const role = String((m as any).role ?? "").toLowerCase();
  const mine = role === "bh" ? await myVerticals(supabase, (m as any).org_id, user.id) : null;
  if (mine && mine.ids.length < 2) redirect("/pl"); // one vertical is on P&L Statement
  const data = await loadBuilder(supabase, (m as any).org_id, mine);
  const q = new URLSearchParams(Object.entries(searchParams).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
  return (
    <>
      <PageHeader title="P&L Builder" subtitle={mine ? "The P&L of your verticals, one by one and together. Ask for any mix of them" : "Ask for any P&L: by main business, asset, Managing Director, vertical or any mix of them"} />
      <PlBuilderClient key={q.get("ask") ?? ""} {...data} query={q.toString()} canEdit={["owner", "cfo"].includes(role)} />
    </>
  );
}
