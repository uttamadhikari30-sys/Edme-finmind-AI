import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import PlBuilderClient from "@/components/pl/pl-builder-client";
import { loadBuilder } from "@/lib/pl/group-load";

export const dynamic = "force-dynamic";

export default async function PlBuilderPage({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const user = await requireUser();
  const supabase = createClient();
  const { data: m, error: unread } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (unread) throw unread;
  if (!m) return null;
  const role = String((m as any).role ?? "").toLowerCase();
  if (role === "bh") redirect("/pl"); // their own vertical is on P&L Statement
  const data = await loadBuilder(supabase, (m as any).org_id);
  const q = new URLSearchParams(Object.entries(searchParams).flatMap(([k, v]) => (typeof v === "string" ? [[k, v]] : [])));
  return (
    <>
      <PageHeader title="P&L Builder" subtitle="Ask for any P&L: by main business, asset, Managing Director, vertical or any mix of them" />
      <PlBuilderClient key={q.get("ask") ?? ""} {...data} query={q.toString()} canEdit={["owner", "cfo"].includes(role)} />
    </>
  );
}
