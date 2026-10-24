export const MAX_CHAT_MESSAGE_CHARACTERS = 12_000;
export const CHAT_MESSAGE_EDIT_WINDOW_MS = 5 * 60 * 1_000;
export const CHAT_MESSAGE_DELETE_RETENTION_MS = 24 * 60 * 60 * 1_000;
export const MAX_CHAT_FILE_SIZE = 1024 * 1024 * 1024;
export const MAX_STANDARD_FILE_SIZE = 500 * 1024 * 1024;
export const MAX_MARKS_FILE_SIZE = 10 * 1024 * 1024;

// Supabase Free caps an object at 50 MB. Route above 45 MB to R2.
export const SUPABASE_SAFE_FILE_SIZE = 45 * 1024 * 1024;

export function isWithinChatMessageEditWindow(createdAt: string, now = Date.now()) {
  const createdAtMs = Date.parse(createdAt);
  return Number.isFinite(createdAtMs) && now - createdAtMs <= CHAT_MESSAGE_EDIT_WINDOW_MS;
}

export function chatMessageDeleteExpiresAt(deletedAt: string, purgeAfter?: string | null) {
  const explicitExpiry = purgeAfter ? Date.parse(purgeAfter) : Number.NaN;
  if (Number.isFinite(explicitExpiry)) return explicitExpiry;

  const deletedAtMs = Date.parse(deletedAt);
  return Number.isFinite(deletedAtMs) ? deletedAtMs + CHAT_MESSAGE_DELETE_RETENTION_MS : Number.NaN;
}

export function isWithinChatMessageRestoreWindow(
  deletedAt: string,
  purgeAfter?: string | null,
  now = Date.now(),
) {
  const expiresAt = chatMessageDeleteExpiresAt(deletedAt, purgeAfter);
  return Number.isFinite(expiresAt) && now < expiresAt;
}
