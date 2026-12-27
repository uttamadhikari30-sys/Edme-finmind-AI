/** `paper` is the part of brokerage that comes from the consultation paper, and `dept` the
 *  part of own cost that departments charged to the vertical. */
export type PL = { brokerage: number; paper: number; ownCost: number; dept: number; midOffice: number; support: number };

/** Several verticals' plans added into one. A vertical with nothing saved adds nothing. */
export const combine = (list: (PL | null)[]): PL =>
  list.reduce<PL>((t, d) => ({ brokerage: t.brokerage + (d?.brokerage ?? 0), paper: t.paper + (d?.paper ?? 0), dept: t.dept + (d?.dept ?? 0), ownCost: t.ownCost + (d?.ownCost ?? 0), midOffice: t.midOffice + (d?.midOffice ?? 0), support: t.support + (d?.support ?? 0) }), { brokerage: 0, paper: 0, ownCost: 0, dept: 0, midOffice: 0, support: 0 });
