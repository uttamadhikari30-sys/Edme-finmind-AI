"use client";

import Image from "next/image";
import SignOutButton from "@/components/shell/sign-out";
import ThemeSwitcher, { AmountsSwitcher } from "@/components/shell/theme-switcher";
import { approverLabel, deptLabel } from "@/lib/dept-costs/model";
import UnsavedGuard from "@/components/shell/unsaved-guard";
import AskBox from "@/components/ui/ask-box";

/** The whole app as a department or department head sees it: one page and a way out. */
export default function DeptShell({ user, children }: { user: { department: string | null; approver: string | null; full_name: string | null; email: string; is_active: boolean }; children: React.ReactNode }) {
  return (
    <>
      <UnsavedGuard />
      <AskBox />
      <header className="sticky top-0 z-[90] flex h-[60px] items-center gap-3 border-b border-[var(--border)] bg-card px-4 sm:px-5 print:hidden">
        <Image src="/edme-logo.png" alt="Edme Insurance Brokers" width={167} height={40} priority className="h-8 w-auto sm:h-10" />
        <span className="hidden border-l border-[var(--border)] py-1.5 pl-3.5 text-[14px] font-bold text-ink sm:block">FINMIND AI</span>
        <div className="ml-auto hidden text-right leading-tight sm:block">
          <div className="text-[13.5px] font-semibold text-ink">{user.full_name || user.email}</div>
          <div className="text-[12.5px] text-ink-subtle">{user.approver ? approverLabel(user.approver) : `${deptLabel(user.department ?? "")} Department`}</div>
        </div>
        <div className="flex items-center gap-1 max-sm:ml-auto"><ThemeSwitcher /><AmountsSwitcher /><SignOutButton /></div>
      </header>
      <main className="page-in mx-auto max-w-[1880px] p-4 pb-16 sm:px-5">
        {user.is_active ? children : (
          <div className="mx-auto mt-16 max-w-md rounded-[10px] border border-[var(--border)] bg-card p-8 text-center">
            <h1 className="font-serif text-[20px] font-semibold text-ink">This login is inactive</h1>
            <p className="mt-2 text-[13.5px] text-ink-muted">Please contact the Finance team if you require access.</p>
          </div>
        )}
      </main>
    </>
  );
}
