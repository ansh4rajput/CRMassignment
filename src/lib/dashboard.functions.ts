import { createServerFn } from "@tanstack/react-start";

async function serverDeps() {
  const [{ db }, { requireStaffUser }] = await Promise.all([
    import("@/lib/db.server"),
    import("@/lib/auth-middleware.server"),
  ]);
  return { db, requireStaffUser };
}

const ACTIVE_STATUSES = ["in_progress", "draft_ready", "revision"];

export interface RecentAssignmentRow {
  id: string;
  title: string;
  status: string;
  deadline: string | null;
  created_at: string;
  client_name: string;
}

export const getDashboardStats = createServerFn({ method: "GET" }).handler(async () => {
  const { db, requireStaffUser } = await serverDeps();
  requireStaffUser();

  const users = (db.prepare("SELECT COUNT(*) as c FROM clients").get() as { c: number }).c;
  const active = (
    db
      .prepare(`SELECT COUNT(*) as c FROM assignments WHERE status IN (${ACTIVE_STATUSES.map(() => "?").join(",")})`)
      .get(...ACTIVE_STATUSES) as { c: number }
  ).c;
  const completed = (db.prepare("SELECT COUNT(*) as c FROM assignments WHERE status = 'completed'").get() as { c: number }).c;
  const pending = (db.prepare("SELECT COUNT(*) as c FROM assignments WHERE status = 'pending'").get() as { c: number }).c;
  const recent = db
    .prepare(
      `SELECT a.id, a.title, a.status, a.deadline, a.created_at, c.name as client_name
       FROM assignments a JOIN clients c ON c.id = a.client_id
       ORDER BY a.created_at DESC LIMIT 6`,
    )
    .all() as RecentAssignmentRow[];

  return { users, active, completed, pending, recent };
});
