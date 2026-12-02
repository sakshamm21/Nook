/** Minimal async SQL interface so the repository runs on Tauri SQLite and in tests. */
export interface Db {
  execute(sql: string, params?: unknown[]): Promise<{ lastInsertId: number; rowsAffected: number }>;
  select<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
}

export async function openTauriDb(): Promise<Db> {
  const { default: Database } = await import("@tauri-apps/plugin-sql");
  const conn = await Database.load("sqlite:nook.db");
  await conn.execute("PRAGMA journal_mode = WAL");
  await conn.execute("PRAGMA foreign_keys = ON");
  return {
    async execute(sql, params = []) {
      const r = await conn.execute(sql, params);
      return { lastInsertId: r.lastInsertId ?? 0, rowsAffected: r.rowsAffected };
    },
    select: (sql, params = []) => conn.select(sql, params),
  };
}
