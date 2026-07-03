// Server-only SQLite connection. Do not import from client-bundled code.
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { schemaSql } from "./schema.ts";

// One-time migration for databases created before client-level chat existed:
// messages.assignment_id was NOT NULL with no client_id column. SQLite can't
// relax a NOT NULL constraint or add a CHECK via ALTER, so rebuild the table.
function migrateMessagesClientId(database: Database.Database) {
  const columns = database.prepare("PRAGMA table_info(messages)").all() as { name: string }[];
  if (columns.length === 0 || columns.some((c) => c.name === "client_id")) return;

  try {
    database.exec("PRAGMA foreign_keys = OFF");
    database.exec(`
      BEGIN;
      ALTER TABLE messages RENAME TO messages_old;
      CREATE TABLE messages (
        id TEXT PRIMARY KEY,
        assignment_id TEXT REFERENCES assignments(id) ON DELETE CASCADE,
        client_id TEXT REFERENCES clients(id) ON DELETE CASCADE,
        sender_type TEXT NOT NULL CHECK (sender_type IN ('staff','client')),
        sender_name TEXT NOT NULL,
        body TEXT,
        file_id TEXT,
        created_at TEXT NOT NULL,
        CHECK ((assignment_id IS NOT NULL) <> (client_id IS NOT NULL))
      );
      INSERT INTO messages (id, assignment_id, client_id, sender_type, sender_name, body, file_id, created_at)
        SELECT id, assignment_id, NULL, sender_type, sender_name, body, file_id, created_at FROM messages_old;
      DROP TABLE messages_old;
      CREATE INDEX IF NOT EXISTS idx_messages_assignment ON messages(assignment_id, created_at);
      CREATE INDEX IF NOT EXISTS idx_messages_client ON messages(client_id, created_at);
      COMMIT;
    `);
  } catch (err) {
    console.error("[db] migrateMessagesClientId failed:", err);
    throw err;
  } finally {
    database.exec("PRAGMA foreign_keys = ON");
  }
}

function createDb() {
  const dbPath = process.env.DB_PATH || path.join(process.cwd(), "data", "app.db");
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const database = new Database(dbPath);
  database.pragma("journal_mode = WAL");
  database.pragma("foreign_keys = ON");
  database.exec(schemaSql);
  migrateMessagesClientId(database);
  return database;
}

declare global {
  var __appDb: Database.Database | undefined;
}

// Cache on globalThis so Vite/HMR module reloads in dev don't reopen the file repeatedly.
export const db: Database.Database = globalThis.__appDb ?? (globalThis.__appDb = createDb());

export function newId(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}
