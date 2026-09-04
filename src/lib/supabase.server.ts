// Server-only Supabase client using the service role key — bypasses RLS entirely.
// This app does NOT use Supabase Auth; used purely as Postgres + Storage infrastructure.
// Every table/route here is still gated by our own requireStaffUser()/requireClient() checks.
import { createClient } from "@supabase/supabase-js";

function createAdminClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

declare global {
  var __supabaseAdmin: ReturnType<typeof createAdminClient> | undefined;
}

export const supabase: ReturnType<typeof createAdminClient> = new Proxy(
  {} as ReturnType<typeof createAdminClient>,
  {
    get(_, prop, receiver) {
      if (!globalThis.__supabaseAdmin) globalThis.__supabaseAdmin = createAdminClient();
      return Reflect.get(globalThis.__supabaseAdmin, prop, receiver);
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
