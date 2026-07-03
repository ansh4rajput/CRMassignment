// Server-only session + password primitives.
import crypto from "node:crypto";
import { getCookie, setCookie, deleteCookie } from "@tanstack/react-start/server";
import { db, newId, nowIso } from "./db.server.ts";

const SESSION_COOKIE = "session";
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

// --- Password hashing (scrypt, no extra dependency) ---

const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_KEYLEN = 64;

function scryptAsync(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, SCRYPT_KEYLEN, { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P }, (err, derivedKey) => {
      if (err) reject(err);
      else resolve(derivedKey);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const hash = await scryptAsync(password, salt);
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function verifyPassword(storedHash: string, password: string): Promise<boolean> {
  const parts = storedHash.split("$");
  if (parts.length !== 6 || parts[0] !== "scrypt") return false;
  const [, nStr, rStr, pStr, saltB64, hashB64] = parts;
  const salt = Buffer.from(saltB64, "base64");
  const expected = Buffer.from(hashB64, "base64");
  const derivedKey = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(
      password,
      salt,
      expected.length,
      { N: Number(nStr), r: Number(rStr), p: Number(pStr) },
      (err, derived) => (err ? reject(err) : resolve(derived)),
    );
  });
  if (derivedKey.length !== expected.length) return false;
  return crypto.timingSafeEqual(derivedKey, expected);
}

// Computed lazily (not at module scope) so it never blocks server startup, but cached
// across calls within the process so every "user not found" login takes real scrypt work.
let dummyHashPromise: Promise<string> | null = null;
export function getDummyPasswordHash(): Promise<string> {
  if (!dummyHashPromise) dummyHashPromise = hashPassword("dummy-password-for-timing-defense");
  return dummyHashPromise;
}

// --- Sessions ---

export interface StaffUser {
  id: string;
  email: string;
  name: string;
}

function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function createSession(staffUserId: string): string {
  const rawToken = crypto.randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();
  db.prepare("INSERT INTO sessions (id, staff_user_id, expires_at, created_at) VALUES (?, ?, ?, ?)").run(
    hashToken(rawToken),
    staffUserId,
    expiresAt,
    nowIso(),
  );
  return rawToken;
}

export function revokeAllSessionsForUser(staffUserId: string): void {
  db.prepare("DELETE FROM sessions WHERE staff_user_id = ?").run(staffUserId);
}

export function revokeSessionByRawToken(rawToken: string): void {
  db.prepare("DELETE FROM sessions WHERE id = ?").run(hashToken(rawToken));
}

export function findValidSession(rawToken: string): StaffUser | null {
  const row = db
    .prepare(
      `SELECT su.id as id, su.email as email, su.name as name
       FROM sessions s
       JOIN staff_users su ON su.id = s.staff_user_id
       WHERE s.id = ? AND s.expires_at > ?`,
    )
    .get(hashToken(rawToken), nowIso()) as StaffUser | undefined;
  return row ?? null;
}

// --- Cookie helpers ---

export function setSessionCookie(rawToken: string): void {
  setCookie(SESSION_COOKIE, rawToken, {
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: SESSION_TTL_MS / 1000,
  });
}

export function clearSessionCookie(): void {
  deleteCookie(SESSION_COOKIE, { path: "/" });
}

export function readSessionCookie(): string | null {
  return getCookie(SESSION_COOKIE) ?? null;
}

// --- Staff user lookups (used by login + seed script) ---

export function findStaffUserByEmail(email: string): (StaffUser & { passwordHash: string }) | null {
  const row = db
    .prepare("SELECT id, email, name, password_hash as passwordHash FROM staff_users WHERE email = ?")
    .get(email) as (StaffUser & { passwordHash: string }) | undefined;
  return row ?? null;
}

export function createStaffUser(email: string, passwordHash: string, name: string): StaffUser {
  const id = newId();
  db.prepare("INSERT INTO staff_users (id, email, password_hash, name, created_at) VALUES (?, ?, ?, ?, ?)").run(
    id,
    email,
    passwordHash,
    name,
    nowIso(),
  );
  return { id, email, name };
}
