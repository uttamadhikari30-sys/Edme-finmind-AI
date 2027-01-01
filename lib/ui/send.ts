/** Sends a change to the server. `error` is written for people; without one it was saved. */
export async function sendTo<T = {}>(url: string, body: object | FormData): Promise<{ error?: string } & Partial<T>> {
  try {
    const r = await fetch(url, body instanceof FormData ? { method: "POST", body } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), j = await r.json().catch(() => ({}));
    if (r.ok && j.ok) return j;
    return { ...j, error: j.error || (r.redirected ? "Your session has ended. Please sign in again in another tab, then return here." : "The request could not be completed. Please try again.") };
  } catch { return { error: "The request could not be completed. Please check your connection and try again." } as { error: string } & Partial<T>; }
}
