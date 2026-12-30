type DbError = { code?: string; message?: string };

/** What a person reads when the database refuses a change: its own sentence where that was
 *  written for them, otherwise `other`. Anything else is logged for us to look into. */
export function dbMessage(e: DbError, other: string): string {
  if (["P0001", "42501", "23514"].includes(e.code ?? "") && e.message && !/permission denied|violates/i.test(e.message)) return e.message;
  console.error("database", e.code, e.message);
  return other;
}
/** The function or table comes with a database change that has not been applied yet. */
export const notReady = (e: DbError | null | undefined) => !!e && ["PGRST202", "PGRST205", "42P01", "42703", "PGRST204"].includes(e.code ?? "");
