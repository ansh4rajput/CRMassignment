// Server-only local disk storage — replaces Supabase Storage.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const UPLOAD_ROOT = path.join(process.cwd(), "data", "uploads");

export function buildStoragePath(assignmentId: string, actor: "staff" | "client", fileName: string): string {
  const safe = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
  return `${assignmentId}/${actor}/${Date.now()}-${safe}`;
}

function resolveAbsolutePath(storagePath: string): string {
  const abs = path.join(UPLOAD_ROOT, storagePath);
  const normalizedRoot = path.normalize(UPLOAD_ROOT + path.sep);
  if (!path.normalize(abs).startsWith(normalizedRoot)) {
    throw new Error("Invalid storage path");
  }
  return abs;
}

export async function saveFile(storagePath: string, data: Buffer | Uint8Array): Promise<void> {
  const abs = resolveAbsolutePath(storagePath);
  await fs.promises.mkdir(path.dirname(abs), { recursive: true });
  await fs.promises.writeFile(abs, data);
}

export async function readFile(storagePath: string): Promise<Buffer> {
  return fs.promises.readFile(resolveAbsolutePath(storagePath));
}

export async function deleteFiles(storagePaths: string[]): Promise<void> {
  await Promise.all(
    storagePaths.map(async (p) => {
      try {
        await fs.promises.unlink(resolveAbsolutePath(p));
      } catch (err) {
        if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") throw err;
      }
    }),
  );
}

// --- Signed download tokens (replaces Supabase's createSignedUrl) ---

function getSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error("SESSION_SECRET is not set");
  return secret;
}

export function signDownloadToken(fileId: string, expiresInSec = 600): string {
  const expiresAt = Date.now() + expiresInSec * 1000;
  const payload = `${fileId}.${expiresAt}`;
  const sig = crypto.createHmac("sha256", getSecret()).update(payload).digest("base64url");
  return Buffer.from(`${payload}.${sig}`).toString("base64url");
}

export function verifyDownloadToken(token: string): string | null {
  let decoded: string;
  try {
    decoded = Buffer.from(token, "base64url").toString("utf-8");
  } catch {
    return null;
  }
  const parts = decoded.split(".");
  if (parts.length !== 3) return null;
  const [fileId, expiresAtStr, sig] = parts;
  const payload = `${fileId}.${expiresAtStr}`;
  const expectedSig = crypto.createHmac("sha256", getSecret()).update(payload).digest("base64url");
  if (sig.length !== expectedSig.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expectedSig))) {
    return null;
  }
  const expiresAt = Number(expiresAtStr);
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) return null;
  return fileId;
}
