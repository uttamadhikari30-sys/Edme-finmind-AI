"use client";

import { useState } from "react";
import Money from "@/components/ui/money";
import { dayLabel } from "@/lib/dept-costs/timeline";
import type { ClientRow } from "@/lib/path-to-aop";
import { cn } from "@/lib/utils";
import { CLIENT_RESULTS, clientResult, type NamedClient } from "@/lib/variance";

const FIRST = 8;

/** The Business Head picks the clients a recovery will come from. */
export function PickClients({ clients, picked, onChange, by }: { /** Open renewals due by the chosen month. */ clients: ClientRow[]; picked: string[]; onChange: (ids: string[]) => void; by: string }) {
  const [all, setAll] = useState(false);
  const on = clients.filter((c) => picked.includes(c.clientId)), shown = all ? clients : clients.filter((c, i) => i < FIRST || picked.includes(c.clientId));
  return (
    <fieldset className="md:col-span-2">
      <legend className="text-[12.5px] font-semibold text-ink-muted">Clients this recovery will come from <span className="font-normal">(optional)</span></legend>
      {clients.length === 0 ? <p className="mt-1 text-[13px] text-ink-subtle">No open renewals are due by {by}.</p> : <>
        <div className="mt-1 max-h-[320px] overflow-auto rounded-lg border border-[var(--border)] bg-card">
          <ul className="divide-y divide-[var(--border-2)]">
            {shown.map((c) => (
              <li key={c.key}><label className={cn("flex cursor-pointer items-center gap-3 px-3 py-2", picked.includes(c.clientId) && "bg-navy/[0.07]")}>
                <input type="checkbox" checked={picked.includes(c.clientId)} onChange={(e) => onChange(e.target.checked ? [...picked, c.clientId] : picked.filter((x) => x !== c.clientId))} className="h-4 w-4 shrink-0 accent-navy" />
                <span className="min-w-0 flex-1"><span className="block text-[13.5px] font-semibold text-ink">{c.client}</span>
                  <span className="block text-[12.5px] text-ink-subtle">{c.policies > 1 ? `${c.policies} policies, first expiry` : "Expires"} {dayLabel(c.expiry)}. Chance of renewal {(c.chance * 100).toFixed(0)}%</span></span>
                <span className="font-mono text-[13.5px] font-semibold text-ink"><Money v={c.amount} /></span>
              </label></li>
            ))}
          </ul>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px]">
          <span aria-live="polite" className="text-ink-muted">{on.length === 0 ? "None selected" : <>{on.length} selected, brokerage <b className="font-semibold text-ink"><Money v={on.reduce((t, c) => t + c.amount, 0)} /></b></>}</span>
          {clients.length > FIRST && <button type="button" onClick={() => setAll(!all)} className="font-semibold text-navy hover:underline">{all ? "Show fewer" : `Show all ${clients.length} clients`}</button>}
        </div>
      </>}
    </fieldset>
  );
}

/** The named clients and how their renewals stand in the policy register. */
export function NamedClients({ clients, today }: { clients: NamedClient[]; today: string }) {
  return (
    <ul className="divide-y divide-[var(--border-2)] rounded-lg border border-[var(--border)] bg-card">
      {clients.map((c) => {
        const k = clientResult(c), res = CLIENT_RESULTS[k];
        return (
          <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2">
            <span className="min-w-[160px] flex-1"><span className="block text-[13.5px] font-semibold text-ink">{c.name}</span>
              <span className="block text-[12.5px] text-ink-subtle">{c.policies > 1 ? `${c.policies} policies, first expiry` : "Expiry"} {dayLabel(c.expiry)}{k === "open" && c.expiry < today && <b className="font-semibold text-edred">. Expired, still open</b>}</span></span>
            <span className="font-mono text-[13.5px] font-semibold text-ink"><Money v={c.amount} /></span>
            <span className={`pill ${res.pill}`}>{res.label}</span>
          </li>
        );
      })}
    </ul>
  );
}
