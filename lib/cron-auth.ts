import type { NextRequest } from "next/server";

/** Scheduled jobs have no signed-in user, so the shared secret is their only
 *  lock. Vercel sends it by itself once CRON_SECRET is set. Unset means closed. */
export function cronAllowed(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  return !!secret && req.headers.get("authorization") === `Bearer ${secret}`;
}
