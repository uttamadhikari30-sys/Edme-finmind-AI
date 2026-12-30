import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import PageHeader from "@/components/ui/page-header";
import ControlsClient from "@/components/controls/controls-client";
import MonthCloseClient from "@/components/controls/month-close-client";
import { loadControls } from "@/lib/controls/load";
import { loadCloseStatus } from "@/lib/month-close";

export const dynamic = "force-dynamic";

export default async function MonthClosePage() {
  const user = await requireUser(), supabase = createClient();
  const { data: member, error: unread } = await supabase.from("org_members").select("org_id, role").eq("user_id", user.id).limit(1).maybeSingle();
  if (unread) throw unread;
  if (!member) return null;
  if (((member as any).role as string).toLowerCase() === "bh") redirect("/dashboard");
  const status = await loadCloseStatus(supabase);
  if (!status) redirect("/dashboard");
  return (
    <>
      <PageHeader title="Month Close" subtitle="Finance prepares each month, and the CFO signs it off. The entries of a closed month cannot be changed" />
      <MonthCloseClient key={JSON.stringify(status.months.map((m) => m.history.length))} status={status} />
      <section id="review" className="mt-8 scroll-mt-20">
        <h2 className="mb-1 font-serif text-[18px] font-semibold text-ink">Points to review in the ledger</h2>
        <p className="mb-3 text-[12.5px] text-ink-muted">Duplicates, outliers, unbalanced entries and pending postings, found automatically. They do not stop a month from being closed unless they are in its checklist.</p>
        <ControlsClient {...await loadControls(supabase, (member as any).org_id)} />
      </section>
    </>
  );
}
