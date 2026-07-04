import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

async function authServer() {
  return await import("@/lib/auth.server");
}

export const login = createServerFn({ method: "POST" })
  .validator(z.object({ email: z.string().email(), password: z.string().min(1) }))
  .handler(async ({ data }) => {
    const {
      findStaffUserByEmail,
      verifyPassword,
      getDummyPasswordHash,
      revokeAllSessionsForUser,
      createSession,
      setSessionCookie,
    } = await authServer();

    const user = await findStaffUserByEmail(data.email);
    // Always verify against a real hash, even for unknown emails, so the timing
    // of "no such user" matches "wrong password".
    const hashToCheck = user?.passwordHash ?? (await getDummyPasswordHash());
    const passwordMatches = await verifyPassword(hashToCheck, data.password);
    if (!user || !passwordMatches) throw new Error("Invalid email or password");

    await revokeAllSessionsForUser(user.id);
    const token = await createSession(user.id);
    setSessionCookie(token);
    return { ok: true };
  });

export const logout = createServerFn({ method: "POST" }).handler(async () => {
  const { readSessionCookie, revokeSessionByRawToken, clearSessionCookie } = await authServer();
  const token = readSessionCookie();
  if (token) await revokeSessionByRawToken(token);
  clearSessionCookie();
  return { ok: true };
});

export const getCurrentStaffUser = createServerFn({ method: "GET" }).handler(async () => {
  const { readSessionCookie, findValidSession } = await authServer();
  const token = readSessionCookie();
  return token ? await findValidSession(token) : null;
});
