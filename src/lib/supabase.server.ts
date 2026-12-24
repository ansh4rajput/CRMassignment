// Server-only Supabase client using the service role key — bypasses RLS entirely.
// This app does NOT use Supabase Auth; used purely as Postgres + Storage infrastructure.
// Every table/route here is still gated by our own requireStaffUser()/requireClient() checks.
import { createClient } from "@supabase/supabase-js";
import { activeQuery } from "./crm-visibility";
import { crmDatabaseFetch } from "./crm-request.server";

function createAdminClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: crmDatabaseFetch },
  });
}

declare global {
  var __supabaseAdmin: ReturnType<typeof createAdminClient> | undefined;
}

// Raw client is used only for server-side recycle/cleanup operations.
export function rawCrmDatabase(): ReturnType<typeof createAdminClient> {
  if (!globalThis.__supabaseAdmin) globalThis.__supabaseAdmin = createAdminClient();
  return globalThis.__supabaseAdmin;
}

export const supabase: ReturnType<typeof createAdminClient> = new Proxy(
  {} as ReturnType<typeof createAdminClient>,
  {
    get(_, prop) {
      const client = rawCrmDatabase();
      if (prop === "from") return (table: string) => activeQuery(table, client.from(table));
      const value = Reflect.get(client, prop, client);
      return typeof value === "function" ? value.bind(client) : value;
    },
  },
);

export const FILES_BUCKET = "assignment-files";

export function newId(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}
