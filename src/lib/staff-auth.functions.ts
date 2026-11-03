import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

async function authServer() {
  return await import("@/lib/auth.server");
}

// LOGIN — supports multiple simultaneous devices
export const login = createServerFn({ method: "POST" })
  .validator(
    z.object({
      email: z.string().email(),
      password: z.string().min(1),
    }),
  )
  .handler(async ({ data }) => {
    const {
      findStaffUserByEmail,
      verifyPassword,
      getDummyPasswordHash,
      createSession,
      setSessionCookie,
    } = await authServer();

    const user = await findStaffUserByEmail(data.email);

    const hashToCheck =
      user?.passwordHash ?? (await getDummyPasswordHash());

    const passwordMatches = await verifyPassword(
      hashToCheck,
      data.password,
    );

    if (!user || !passwordMatches) {
      throw new Error("Invalid email or password");
    }

    // Create a separate session for this device.
    // Do not revoke sessions on other devices.
    const token = await createSession(user.id);

    setSessionCookie(token);

    return { ok: true };
  });

// LOGOUT — only signs out the current device
export const logout = createServerFn({
  method: "POST",
}).handler(async () => {
  const {
    readSessionCookie,
    revokeSessionByRawToken,
    clearSessionCookie,
  } = await authServer();

  const token = readSessionCookie();

  if (token) {
    await revokeSessionByRawToken(token);
  }

  clearSessionCookie();

  return { ok: true };
});

// Validate the current device's session
export const getCurrentStaffUser = createServerFn({
  method: "GET",
}).handler(async () => {
  const {
    readSessionCookie,
    findValidSession,
  } = await authServer();

  const token = readSessionCookie();

  return token ? await findValidSession(token) : null;
});
