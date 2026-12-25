export type PL = { brokerage: number; ownCost: number; midOffice: number; support: number };

/** Several verticals' plans added into one. A vertical with nothing saved adds nothing. */
export const combine = (list: (PL | null)[]): PL =>
  list.reduce<PL>((t, d) => ({ brokerage: t.brokerage + (d?.brokerage ?? 0), ownCost: t.ownCost + (d?.ownCost ?? 0), midOffice: t.midOffice + (d?.midOffice ?? 0), support: t.support + (d?.support ?? 0) }), { brokerage: 0, ownCost: 0, midOffice: 0, support: 0 });
