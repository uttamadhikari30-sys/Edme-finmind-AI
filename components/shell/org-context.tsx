"use client";

import { createContext, useContext } from "react";
import type { Grouping, Structure } from "@/lib/groups";

type OrgContext = {
  orgId: string;
  orgName: string;
  role: string;
  userName: string;
  /** Directors report to this person. */
  isMd?: boolean;
  /** The verticals and their groups. A Business Head has one vertical, and none of this. */
  structure?: Structure;
};

const Ctx = createContext<OrgContext | null>(null);

export function OrgProvider({ value, children }: { value: OrgContext; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** The groups that can be chosen in a list of verticals. The companies have a list of their own. */
export function useGroupings(): Grouping[] {
  const all = useContext(Ctx)?.structure?.groupings;
  return all ? all.filter((g) => g.id !== "company") : NONE;
}
const NONE: Grouping[] = [];

export function useOrg() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useOrg must be used inside OrgProvider");
  return v;
}
