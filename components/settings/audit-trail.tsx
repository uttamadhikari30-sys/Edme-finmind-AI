"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";

export type AuditRow = {
  id: string;
  created_at: string;
  actor_email: string | null;
  actor_name: string | null;
  actor_role: string | null;
  action: string;
  entity: string | null;
  summary: string | null;
  metadata: Record<string, any> | null;
};

// Map an action prefix to a display group + colour.
const GROUPS: Record<string, { label: string; color: string }> = {
  user: { label: "Users", color: "var(--red)" },
  aop: { label: "AOP", color: "var(--ink-text)" },
  client: { label: "Clients", color: "var(--green)" },
  dp: { label: "Debtors/Payables", color: "var(--gold)" },
  other: { label: "Other", color: "var(--text-3)" },
};
const groupOf = (action: string) => action.split(".")[0] in GROUPS ? action.split(".")[0] : "other";

function relTime(iso: string): string {
  const then = new Date(iso).getTime();
  const diff = Date.now() - then;
  const s = Math.round(diff / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 30) return `${d}d ago`;
  return fmtAbs(iso);
}

// Deterministic absolute format (fixed locale + UTC) so server & client render
// identically — avoids React hydration mismatches from locale-dependent dates.
const ABS_FMT = new Intl.DateTimeFormat("en-GB", {
  timeZone: "UTC",
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
function fmtAbs(iso: string): string {
  try {
    return ABS_FMT.format(new Date(iso)) + " UTC";
  } catch {
    return iso;
  }
}

export default function AuditTrail({ rows }: { rows: AuditRow[] }) {
  const [q, setQ] = useState("");
  const [group, setGroup] = useState<string>("all");
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(50);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const groupsPresent = useMemo(() => {
    const set = new Set(rows.map((r) => groupOf(r.action)));
    return Array.from(set);
  }, [rows]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      if (group !== "all" && groupOf(r.action) !== group) return false;
      if (!needle) return true;
      return (
        (r.summary ?? "").toLowerCase().includes(needle) ||
        (r.actor_email ?? "").toLowerCase().includes(needle) ||
        (r.actor_name ?? "").toLowerCase().includes(needle) ||
        r.action.toLowerCase().includes(needle)
      );
    });
  }, [rows, q, group]);

  const shown = filtered.slice(0, limit);

  return (
    <Card>
      <CardHeader
        title="Audit Trail"
        tag={{ label: `${rows.length} events`, tone: "navy" }}
        right={<span className="text-[11px] text-ink-subtle">Permanent record, visible to administrators</span>}
      />
      <CardBody>
        {/* Controls */}
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <input
            value={q}
            onChange={(e) => { setQ(e.target.value); setLimit(50); }}
            placeholder="Search action, person or description…"
            className="flex-1 min-w-[220px] text-[12.5px] rounded-lg border border-[var(--border)] px-3 py-1.5 focus:border-navy outline-none"
          />
          <div className="flex flex-wrap gap-1.5">
            <Chip active={group === "all"} onClick={() => setGroup("all")} label="All" />
            {groupsPresent.map((g) => (
              <Chip key={g} active={group === g} onClick={() => setGroup(g)} label={GROUPS[g].label} color={GROUPS[g].color} />
            ))}
          </div>
        </div>

        {shown.length === 0 ? (
          <div className="text-[12.5px] text-ink-muted py-8 text-center">No activity recorded{q || group !== "all" ? " match your filter" : " yet"}.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[12px] border-collapse">
              <thead>
                <tr className="text-[11px] uppercase tracking-wider text-ink-subtle text-left border-b border-[var(--border)]">
                  <th className="py-2 pr-3 font-bold">When</th>
                  <th className="py-2 pr-3 font-bold">Who</th>
                  <th className="py-2 pr-3 font-bold">Action</th>
                  <th className="py-2 pr-3 font-bold">Details</th>
                  <th className="py-2 font-bold w-6"></th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => {
                  const g = GROUPS[groupOf(r.action)];
                  const isOpen = open === r.id;
                  const hasMeta = r.metadata && Object.keys(r.metadata).length > 0;
                  return (
                    <Fragment key={r.id}>
                      <tr
                        className="border-b border-[var(--border-2)] hover:bg-navy/[0.02] cursor-pointer align-top"
                        onClick={() => hasMeta && setOpen(isOpen ? null : r.id)}
                      >
                        <td className="py-2 pr-3 whitespace-nowrap">
                          <div className="font-semibold text-ink">{mounted ? relTime(r.created_at) : fmtAbs(r.created_at)}</div>
                          <div className="text-[11px] text-ink-subtle">{fmtAbs(r.created_at)}</div>
                        </td>
                        <td className="py-2 pr-3">
                          <div className="font-semibold text-ink">{r.actor_name || r.actor_email || "—"}</div>
                          <div className="text-[11px] text-ink-subtle">
                            {r.actor_email && r.actor_name ? r.actor_email : ""}
                            {r.actor_role ? <span className="ml-1 uppercase">· {r.actor_role}</span> : ""}
                          </div>
                        </td>
                        <td className="py-2 pr-3">
                          <span className="text-[11px] font-bold px-1.5 py-0.5 rounded text-white whitespace-nowrap" style={{ background: `color-mix(in srgb, ${g.color} 62%, black)` }}>
                            {r.action}
                          </span>
                        </td>
                        <td className="py-2 pr-3 text-ink-muted">{r.summary || "—"}</td>
                        <td className="py-2 text-ink-subtle text-center">{hasMeta ? (isOpen ? "▾" : "▸") : ""}</td>
                      </tr>
                      {isOpen && hasMeta && (
                        <tr className="border-b border-[var(--border-2)] bg-navy/[0.02]">
                          <td colSpan={5} className="py-2 px-3">
                            <pre className="text-[11px] text-ink-muted font-mono whitespace-pre-wrap break-all">{JSON.stringify(r.metadata, null, 2)}</pre>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {filtered.length > limit && (
          <div className="mt-3 text-center">
            <button onClick={() => setLimit((l) => l + 50)} className="text-[12px] font-semibold text-navy hover:underline">
              Show more ({filtered.length - limit} older)
            </button>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function Chip({ active, onClick, label, color }: { active: boolean; onClick: () => void; label: string; color?: string }) {
  return (
    <button
      onClick={onClick}
      className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
        active ? "text-white border-transparent" : "bg-card text-ink-muted border-[var(--border)] hover:border-navy"
      }`}
      style={active ? { background: `color-mix(in srgb, ${color || "var(--navy)"} 62%, black)` } : undefined}
    >
      {label}
    </button>
  );
}
