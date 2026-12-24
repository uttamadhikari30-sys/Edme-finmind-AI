import { randomInt } from "node:crypto";

/** A strong one-time password. The person must replace it when they sign in. */
export function tempPassword(length = 12): string {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnpqrstuvwxyz", "23456789", "@#$&"];
  const all = sets.join("");
  const out = Array.from({ length }, (_, i) => { const s = sets[i] ?? all; return s[randomInt(s.length)]; });
  for (let i = out.length - 1; i > 0; i--) { const j = randomInt(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out.join("");
}
