import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Sidebar from "@/components/shell/sidebar";
import Header from "@/components/shell/header";
import CommandPalette from "@/components/shell/command-palette";
import FinmindCopilot from "@/components/ai/finmind-copilot";
import PageTabs from "@/components/shell/page-tabs";
import DeptShell from "@/components/shell/dept-shell";
import Arrive from "@/components/shell/arrive";
import { OrgProvider } from "@/components/shell/org-context";
import { teamOf } from "@/lib/aop/managing-directors";
import { loadStructureFor } from "@/lib/groups-load";
import { myVerticals } from "@/lib/own-vertical";
import { loadTasks } from "@/lib/tasks";
import UnsavedGuard from "@/components/shell/unsaved-guard";
import AskBox from "@/components/ui/ask-box";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: membership, error: unread } = await supabase
    .from("org_members")
    .select("org_id, role, full_name, organizations(id, name, slug, currency)")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();
  if (unread) throw unread; // never mistaken for a new account

  if (!membership) {
    // Department logins are not company members; they get their own small shell.
    const { data: d, error } = await supabase.from("dept_users").select("department, approver, full_name, email, is_active").eq("user_id", user.id).maybeSingle();
    if (error) throw error;
    if (d) return <><Arrive /><DeptShell user={d as any}>{(d as any).is_active ? children : null}</DeptShell></>;
    redirect("/onboarding");
  }

  const org = (membership.organizations as unknown) as { id: string; name: string; slug: string; currency: string };
  const fullName =
    membership.full_name ||
    (user.user_metadata?.full_name as string | undefined) ||
    user.email ||
    "User";

  const role = (membership.role || "").toLowerCase();
  const mine = role === "bh" ? myVerticals(supabase, org.id, user.id) : Promise.resolve(null);
  const [tasks, team, own, structure] = await Promise.all([
    loadTasks(supabase, { orgId: org.id, role, userId: user.id }),
    teamOf(supabase, org.id, user.id),
    mine,
    mine.then((m) => loadStructureFor(supabase, org.id, m)),
  ]);

  return (
    <OrgProvider value={{ orgId: org.id, orgName: org.name, role: membership.role, userName: fullName, isMd: !!team, noPlan: !!own?.md && !own.own, structure }}>
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[400] focus:rounded-lg focus:bg-navy focus:px-4 focus:py-2 focus:text-white">Skip to the page</a>
      <Sidebar userName={fullName} userRole={role} tasks={tasks} />
      <Header tasks={tasks} />
      <main id="content" className="min-h-screen pt-[60px] lg:ml-[256px] print:ml-0 print:pt-0">
        <div className="page-in mx-auto max-w-[1880px] p-4 pb-24 sm:px-5">
          <PageTabs />
          {children}
        </div>
      </main>
      <UnsavedGuard />
      <AskBox />
      <CommandPalette />
      <FinmindCopilot />
      <Arrive />
    </OrgProvider>
  );
}
