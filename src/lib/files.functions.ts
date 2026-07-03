import { createServerFn } from "@tanstack/react-start";
import type { FileRow } from "@/lib/assignments.functions";

async function serverDeps() {
  const [{ db }, { requireStaffUser }] = await Promise.all([
    import("@/lib/db.server"),
    import("@/lib/auth-middleware.server"),
  ]);
  return { db, requireStaffUser };
}

export const listAllFiles = createServerFn({ method: "GET" }).handler(async () => {
  const { db, requireStaffUser } = await serverDeps();
  requireStaffUser();
  return db.prepare("SELECT * FROM files ORDER BY created_at DESC LIMIT 200").all() as FileRow[];
});
