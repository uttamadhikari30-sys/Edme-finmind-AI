"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { dbMessage } from "@/lib/supabase/message";

/** Posts a draft. null when it is in the ledger, else the sentence to show. */
export async function postEntry(supabase: ReturnType<typeof createClient>, id: string): Promise<string | null> {
  const { error } = await supabase.rpc("fn_post_journal_entry", { p_je_id: id });
  if (error) return dbMessage(error, "The entry was not posted. Check that debits equal credits and that its period is open.");
  // The function reports success even when the person's role stopped the change.
  const { data, error: readErr } = await supabase.from("journal_entries").select("status").eq("id", id).maybeSingle();
  if (readErr) return "The posting could not be confirmed. Reload the page to see the status of the entry.";
  return (data as any)?.status === "posted" ? null : "The entry was not posted. Your role may not have permission to post entries.";
}

export default function PostButton({ id }: { id: string }) {
  const router = useRouter();
  const supabase = createClient();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function post() {
    setBusy(true);
    setErr(null);
    const problem = await postEntry(supabase, id);
    setBusy(false);
    if (problem) return setErr(problem);
    router.refresh();
  }

  return (
    <div className="flex items-center gap-2">
      {err && <span className="text-[11px] text-edred">{err}</span>}
      <button
        onClick={post}
        disabled={busy}
        className="px-3 py-1.5 rounded-lg bg-navy text-white text-xs font-semibold hover:bg-navy-800 disabled:opacity-60"
      >
        {busy ? "Posting…" : "Post"}
      </button>
    </div>
  );
}
