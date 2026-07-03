// Plain .ts (not a separate .sql asset) so this imports identically under Vite's
// build (where a sibling asset file wouldn't travel with the bundled server chunk)
// and under plain Node (scripts/seed-staff.ts runs outside Vite entirely).
export const schemaSql = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS staff_users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  staff_user_id TEXT NOT NULL REFERENCES staff_users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_staff ON sessions(staff_user_id);

CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  client_token TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_clients_token ON clients(client_token);

CREATE TABLE IF NOT EXISTS assignments (
  id TEXT PRIMARY KEY,
  client_id TEXT NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  price REAL,
  deadline TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  priority TEXT NOT NULL DEFAULT 'normal',
  assigned_staff TEXT,
  internal_notes TEXT,
  progress INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_assignments_client ON assignments(client_id);
CREATE TRIGGER IF NOT EXISTS trg_assignments_updated
AFTER UPDATE ON assignments BEGIN
  UPDATE assignments SET updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = NEW.id;
END;

-- assignment_id XOR client_id: a message belongs either to a specific assignment's
-- thread, or to the client's general (assignment-less) thread, never both/neither.
CREATE TABLE IF NOT EXISTS messages (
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
CREATE INDEX IF NOT EXISTS idx_messages_assignment ON messages(assignment_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_client ON messages(client_id, created_at);

CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  uploader_type TEXT NOT NULL CHECK (uploader_type IN ('staff','client')),
  uploader_name TEXT NOT NULL,
  file_name TEXT NOT NULL,
  storage_path TEXT NOT NULL,
  file_size INTEGER NOT NULL,
  mime_type TEXT,
  visibility TEXT NOT NULL DEFAULT 'shared',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_files_assignment ON files(assignment_id);

CREATE TABLE IF NOT EXISTS timeline_events (
  id TEXT PRIMARY KEY,
  assignment_id TEXT NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  description TEXT NOT NULL,
  actor_type TEXT,
  actor_name TEXT,
  visibility TEXT NOT NULL DEFAULT 'shared',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_timeline_assignment ON timeline_events(assignment_id, created_at);
`;
