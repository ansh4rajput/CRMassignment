import crypto from "node:crypto";
import {
  deleteCookie,
  getCookie,
  setCookie,
} from "@tanstack/react-start/server";

import { supabase } from "@/lib/supabase.server";

const WRITER_SESSION_COOKIE =
  "writer_portal_session";

const WRITER_SESSION_TTL_MS =
  7 * 24 * 60 * 60 * 1000;

function hashValue(value: string): string {
  return crypto
    .createHash("sha256")
    .update(value)
    .digest("hex");
}

export function createWriterPortalToken(): {
  rawToken: string;
  tokenHash: string;
} {
  const rawToken = crypto
    .randomBytes(32)
    .toString("base64url");

  return {
    rawToken,
    tokenHash: hashValue(rawToken),
  };
}

export function hashWriterPortalToken(
  rawToken: string,
): string {
  return hashValue(rawToken);
}

export async function createWriterPortalSession(
  writerId: string,
): Promise<void> {
  const rawToken = crypto
    .randomBytes(32)
    .toString("base64url");

  const expiresAt = new Date(
    Date.now() + WRITER_SESSION_TTL_MS,
  ).toISOString();

  const { error: deleteError } = await supabase
    .from("writer_portal_sessions")
    .delete()
    .eq("writer_id", writerId);

  if (deleteError) {
    throw deleteError;
  }

  const { error: insertError } = await supabase
    .from("writer_portal_sessions")
    .insert({
      id: hashValue(rawToken),
      writer_id: writerId,
      expires_at: expiresAt,
    });

  if (insertError) {
    throw insertError;
  }

  /*
   * Remove the old incorrectly scoped cookie.
   * This can be removed later after all users have updated.
   */
  deleteCookie(WRITER_SESSION_COOKIE, {
    path: "/writer",
  });

  /*
   * Important: use "/" because TanStack server functions
   * are requested through /_serverFn rather than /writer.
   */
  setCookie(WRITER_SESSION_COOKIE, rawToken, {
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    secure:
      process.env.NODE_ENV === "production",
    maxAge: WRITER_SESSION_TTL_MS / 1000,
  });
}

export async function hasValidWriterPortalSession(
  writerId: string,
): Promise<boolean> {
  const rawToken = getCookie(
    WRITER_SESSION_COOKIE,
  );

  if (!rawToken) {
    return false;
  }

  const { data, error } = await supabase
    .from("writer_portal_sessions")
    .select("writer_id")
    .eq("id", hashValue(rawToken))
    .eq("writer_id", writerId)
    .gt(
      "expires_at",
      new Date().toISOString(),
    )
    .maybeSingle();

  if (error) {
    throw error;
  }

  return Boolean(data);
}

export async function clearWriterPortalSession(): Promise<void> {
  const rawToken = getCookie(
    WRITER_SESSION_COOKIE,
  );

  if (rawToken) {
    const { error } = await supabase
      .from("writer_portal_sessions")
      .delete()
      .eq("id", hashValue(rawToken));

    if (error) {
      throw error;
    }
  }

  deleteCookie(WRITER_SESSION_COOKIE, {
    path: "/",
  });

  // Also clear cookies created by the old code.
  deleteCookie(WRITER_SESSION_COOKIE, {
    path: "/writer",
  });
}