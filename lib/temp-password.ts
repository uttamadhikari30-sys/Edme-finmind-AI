/** A random whole number below n, every one equally likely. */
function below(n: number): number {
  const most = Math.floor(2 ** 32 / n) * n, a = new Uint32Array(1);
  do crypto.getRandomValues(a); while (a[0] >= most);
  return a[0] % n;
}

/** A strong one-time password. The person must replace it when they sign in. */
export function tempPassword(length = 12): string {
  const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnpqrstuvwxyz", "23456789", "@#$&"];
  const all = sets.join("");
  const out = Array.from({ length }, (_, i) => { const s = sets[i] ?? all; return s[below(s.length)]; });
  for (let i = out.length - 1; i > 0; i--) { const j = below(i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out.join("");
}
