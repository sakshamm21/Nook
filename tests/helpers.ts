import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import type { Db } from "../src/lib/db";

/** In-memory SQLite using the exact migration the app ships. */
export function memDb(): Db {
  const d = new DatabaseSync(":memory:");
  d.exec("PRAGMA foreign_keys = ON");
  d.exec(readFileSync(new URL("../src-tauri/migrations/001_init.sql", import.meta.url), "utf8"));
  return {
    async execute(sql, params = []) {
      const r = d.prepare(sql).run(...(params as never[]));
      return { lastInsertId: Number(r.lastInsertRowid), rowsAffected: Number(r.changes) };
    },
    async select<T>(sql: string, params: unknown[] = []) {
      return d.prepare(sql).all(...(params as never[])) as T[];
    },
  };
}
