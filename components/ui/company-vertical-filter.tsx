"use client";

import Image from "next/image";
import { useMemo } from "react";
import { useGroupings, useTeamName } from "@/components/shell/org-context";
import { groupAt, groupValue } from "@/lib/groups";

/* ============================================================================
 * Company → Vertical filter — the shared scope bar for every report.
 * Shows the Edme logo + "Edme Platform MIS" branding and the entity in scope,
 * then two dropdowns: Company (Edme Platform / EIBL / ESPL / EGCL) and Vertical.
 * Picking a company narrows the Vertical list to that entity's verticals.
 * The Vertical list also holds the groups of verticals (Retail, Asset 1, a Managing Director).
 * A Managing Director has the list of their own verticals only, and no companies.
 * `value` is the selected vertical id, or a group as lib/groups.ts writes it ("" = all in scope);
 * `onChange` fires with it. lib/scope.ts says which verticals it stands for.
 * ========================================================================== */

export type FilterCompany = { id: string; name: string; short_code: string | null };
export type FilterVertical = { id: string; code: string; name: string; company_id?: string | null };

export default function CompanyVerticalFilter({
  companies,
  verticals,
  value = "",
  company,
  onChange,
  onCompanyChange,
  consolidatedLabel = "All verticals",
  disabled = false,
  compact = false,
  showVertical = true,
}: {
  companies: FilterCompany[];
  verticals: FilterVertical[];
  value?: string; // selected vertical id, "" = all
  company: string; // selected company id, "" = Edme Platform (all)
  onChange?: (verticalId: string) => void;
  onCompanyChange: (companyId: string) => void;
  consolidatedLabel?: string;
  disabled?: boolean;
  compact?: boolean;
  showVertical?: boolean;
}) {
  const shownVerticals = useMemo(
    () => verticals.filter((v) => !company || v.company_id === company),
    [verticals, company]
  );

  // A group is offered when the company chosen has a vertical in it.
  const groupings = useGroupings(), team = useTeamName();
  const shownGroups = useMemo(() => {
    const ids = new Set(shownVerticals.map((v) => v.id));
    return groupings.map((g) => ({ ...g, groups: g.groups.filter((x) => x.units.some((u) => ids.has(u))) })).filter((g) => g.groups.length > 0);
  }, [groupings, shownVerticals]);

  const selectedCompany = companies.find((c) => c.id === company);
  const scopeLabel = team ?? selectedCompany?.name ?? "All entities";

  function pickCompany(next: string) {
    onCompanyChange(next);
    // If the currently selected vertical no longer belongs to this company, reset it.
    if (value && onChange) {
      const group = groupAt(groupings, value);
      const stillValid = verticals.some((v) => (group ? group.units.includes(v.id) : v.id === value) && (!next || v.company_id === next));
      if (!stillValid) onChange("");
    }
  }

  const verticalOption = (v: FilterVertical) => <option key={v.id} value={v.id}>{v.code} · {v.name}</option>;
  const sel = "text-[12px] font-semibold text-navy bg-transparent outline-none cursor-pointer max-w-[220px] disabled:cursor-not-allowed disabled:opacity-60";

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {/* Brand chip — Edme logo + entity in scope */}
      {!compact && (
        <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-lg border border-navy/15 bg-gradient-to-r from-navy/[0.05] to-edgreen/[0.04]">
          <Image src="/edme-logo.png" alt="Edme" width={72} height={20} priority style={{ height: "18px", width: "auto" }} />
          <div className="leading-tight">
            <div className="text-[11px] uppercase tracking-wider font-bold text-ink-subtle">Edme Platform MIS</div>
            <div className="text-[11.5px] font-extrabold text-navy">{scopeLabel}</div>
          </div>
        </div>
      )}

      {/* Company dropdown */}
      {!team && <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-card">
        <span className="text-[11px] uppercase tracking-wider text-ink-subtle font-bold">Company</span>
        <select value={company} onChange={(e) => pickCompany(e.target.value)} disabled={disabled} className={sel}>
          <option value="">Edme Platform · all entities</option>
          {companies.map((c) => (
            <option key={c.id} value={c.id}>
              {c.short_code ? `${c.short_code} · ${c.name}` : c.name}
            </option>
          ))}
        </select>
      </div>}

      {/* Vertical dropdown */}
      {showVertical && (
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--border)] bg-card">
          <span className="text-[11px] uppercase tracking-wider text-ink-subtle font-bold">Vertical</span>
          <select value={value} onChange={(e) => onChange?.(e.target.value)} disabled={disabled} className={sel}>
            <option value="">{team ? "All my verticals" : consolidatedLabel}</option>
            {shownGroups.map((g) => (
              <optgroup key={g.id} label={g.name}>
                {g.groups.map((x) => <option key={x.id} value={groupValue(g.id, x.id)}>{x.name}</option>)}
              </optgroup>
            ))}
            {shownGroups.length ? <optgroup label="Vertical">{shownVerticals.map(verticalOption)}</optgroup> : shownVerticals.map(verticalOption)}
          </select>
        </div>
      )}
    </div>
  );
}
