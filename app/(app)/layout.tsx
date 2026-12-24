import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import Sidebar from "@/components/shell/sidebar";
import Header from "@/components/shell/header";
import CommandPalette from "@/components/shell/command-palette";
import FinmindCopilot from "@/components/ai/finmind-copilot";
import PageTabs from "@/components/shell/page-tabs";
import DeptShell from "@/components/shell/dept-shell";
import { OrgProvider } from "@/components/shell/org-context";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: membership } = await supabase
    .from("org_members")
    .select("org_id, role, full_name, organizations(id, name, slug, currency)")
    .eq("user_id", user.id)
    .limit(1)
    .maybeSingle();

  if (!membership) {
    // Department logins are not company members; they get their own small shell.
    const { data: d } = await supabase.from("dept_users").select("department, approver, full_name, email, is_active").eq("user_id", user.id).maybeSingle();
    if (d) return <DeptShell user={d as any}>{(d as any).is_active ? children : null}</DeptShell>;
    redirect("/onboarding");
  }

  // Costs waiting for a decision, shown as a badge to those who review them.
  let waiting = 0;
  if (["owner", "cfo", "finance"].includes(membership.role)) {
    const { count } = await supabase.from("dept_cost_sheets").select("department", { count: "exact", head: true }).eq("status", "hod_approved");
    waiting = count ?? 0;
  }

  const org = (membership.organizations as unknown) as { id: string; name: string; slug: string; currency: string };
  const fullName =
    membership.full_name ||
    (user.user_metadata?.full_name as string | undefined) ||
    user.email ||
    "User";

  return (
    <OrgProvider value={{ orgId: org.id, orgName: org.name, role: membership.role, userName: fullName }}>
      <Sidebar userName={fullName} userRole={membership.role} badges={{ "department-costs": waiting }} />
      <Header title="FINMIND AI" orgName={org.name} />
      <main className="ml-[256px] pt-[66px] min-h-screen">
        <div className="p-6 page-in">
          <PageTabs />
          {children}
        </div>
      </main>
      <CommandPalette />
      <FinmindCopilot />
    </OrgProvider>
  );
}
