"use client";

import Image from "next/image";
import SignOutButton from "@/components/shell/sign-out";
import ThemeSwitcher from "@/components/shell/theme-switcher";
import { approverLabel, deptLabel } from "@/lib/dept-costs/model";
import UnsavedGuard from "@/components/shell/unsaved-guard";
import AskBox from "@/components/ui/ask-box";

/** The whole app as a department or department head sees it: one page and a way out. */
export default function DeptShell({ user, children }: { user: { department: string | null; approver: string | null; full_name: string | null; email: string; is_active: boolean }; children: React.ReactNode }) {
  return (
    <>
      <UnsavedGuard />
      <AskBox />
      <header className="fm-sidebar sticky top-0 z-[90] flex h-[66px] items-center gap-3 px-4 sm:gap-4 sm:px-6">
        <Image src="/edme-logo.png" alt="Edme Insurance Brokers" width={140} height={34} priority style={{ filter: "brightness(0) invert(1)", opacity: 0.93, height: "28px", width: "auto" }} />
        <div className="hidden sm:block border-l border-white/20 pl-4 font-serif text-[15px] font-bold text-white">FINMIND AI</div>
        <div className="flex-1" />
        <div className="hidden text-right leading-tight sm:block">
          <div className="text-[13px] font-semibold text-white">{user.full_name || user.email}</div>
          <div className="text-[12px] text-white/65">{user.approver ? approverLabel(user.approver) : `${deptLabel(user.department ?? "")} Department`}</div>
        </div>
        <ThemeSwitcher />
        <SignOutButton />
      </header>
      <main className="mx-auto max-w-[1440px] p-6 page-in">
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
