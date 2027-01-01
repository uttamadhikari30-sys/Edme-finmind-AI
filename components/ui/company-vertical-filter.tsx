"use client";

import { useMemo } from "react";
import { useGroupings, useTeamName } from "@/components/shell/org-context";
import { groupAt, groupValue } from "@/lib/groups";
import Pick from "@/components/ui/pick";

/** The scope bar of every report: a company, and a vertical or a group of them (Retail, Asset 1, a Managing Director).
 *  A company narrows the list to its own verticals. A Managing Director has the list of their verticals only.
 *  `value` is the vertical, or a group as lib/groups.ts writes it ("" = all in scope); lib/scope.ts says which
 *  verticals it stands for. */
export type FilterCompany = { id: string; name: string; short_code: string | null };
export type FilterVertical = { id: string; code: string; name: string; company_id?: string | null };

export default function CompanyVerticalFilter({
  companies,
  verticals,
  value = "",
  company,
  onChange,
  onCompanyChange,
  disabled = false,
  showVertical = true,
}: {
  companies: FilterCompany[];
  verticals: FilterVertical[];
  value?: string; // selected vertical id, "" = all
  company: string; // selected company id, "" = Edme Platform (all)
  onChange?: (verticalId: string) => void;
  onCompanyChange: (companyId: string) => void;
  disabled?: boolean;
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

  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2 [#bar_&]:flex-nowrap">
      {!team && (
        <Pick label="Company" value={company} onChange={pickCompany} disabled={disabled}>
          <option value="">All companies</option>
          {companies.map((c) => <option key={c.id} value={c.id}>{c.short_code ? `${c.short_code} · ${c.name}` : c.name}</option>)}
        </Pick>
      )}
      {showVertical && (
        <Pick label="Vertical" value={value} onChange={(v) => onChange?.(v)} disabled={disabled}>
          <option value="">{team ? "All my verticals" : "All verticals"}</option>
          {shownGroups.map((g) => <optgroup key={g.id} label={g.name}>{g.groups.map((x) => <option key={x.id} value={groupValue(g.id, x.id)}>{x.name}</option>)}</optgroup>)}
          {shownGroups.length ? <optgroup label="Vertical">{shownVerticals.map(verticalOption)}</optgroup> : shownVerticals.map(verticalOption)}
        </Pick>
      )}
    </div>
  );
}
