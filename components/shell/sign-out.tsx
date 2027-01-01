"use client";

import { useRouter } from "next/navigation";
import { LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { okToLeave } from "@/lib/ui/unsaved";

/** Ends the session, asking first when a form holds unsaved changes. */
export function useSignOut() {
  const router = useRouter();
  return async () => {
    if (!(await okToLeave())) return;
    await createClient().auth.signOut();
    router.push("/login");
    router.refresh();
  };
}

/** The red Sign out button at the top right of every page. */
export default function SignOutButton() {
  const signOut = useSignOut();
  return (
    <button type="button" onClick={signOut} title="Sign out" aria-label="Sign out" className="ml-1 flex h-9 flex-shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[color-mix(in_oklab,#ed1b2f_90%,black)] px-2.5 text-[13.5px] font-semibold text-white hover:brightness-110 sm:px-3.5">
      <LogOut className="h-4 w-4" aria-hidden />
      <span className="hidden sm:inline">Sign out</span>
    </button>
  );
}
