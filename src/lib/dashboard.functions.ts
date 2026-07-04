import { createServerFn } from "@tanstack/react-start";

async function serverDeps() {
  const [{ supabase }, { requireStaffUser }] = await Promise.all([
    import("@/lib/supabase.server"),
    import("@/lib/auth-middleware.server"),
  ]);
  return { supabase, requireStaffUser };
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
  const { supabase, requireStaffUser } = await serverDeps();
  await requireStaffUser();

  const [{ count: users }, { count: active }, { count: completed }, { count: pending }, { data: recentRaw }] =
    await Promise.all([
      supabase.from("clients").select("id", { count: "exact", head: true }),
      supabase.from("assignments").select("id", { count: "exact", head: true }).in("status", ACTIVE_STATUSES),
      supabase.from("assignments").select("id", { count: "exact", head: true }).eq("status", "completed"),
      supabase.from("assignments").select("id", { count: "exact", head: true }).eq("status", "pending"),
      supabase
        .from("assignments")
        .select("id, title, status, deadline, created_at, clients(name)")
        .order("created_at", { ascending: false })
        .limit(6),
    ]);

  const recent: RecentAssignmentRow[] = (recentRaw ?? []).map((a) => ({
    id: a.id,
    title: a.title,
    status: a.status,
    deadline: a.deadline,
    created_at: a.created_at,
    client_name: (a.clients as unknown as { name: string } | null)?.name ?? "",
  }));

  return { users: users ?? 0, active: active ?? 0, completed: completed ?? 0, pending: pending ?? 0, recent };
});
