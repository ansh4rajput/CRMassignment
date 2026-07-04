import { createServerFn } from "@tanstack/react-start";
import type { FileRow } from "@/lib/assignments.functions";

async function serverDeps() {
  const [{ supabase }, { requireStaffUser }] = await Promise.all([
    import("@/lib/supabase.server"),
    import("@/lib/auth-middleware.server"),
  ]);
  return { supabase, requireStaffUser };
}

export const listAllFiles = createServerFn({ method: "GET" }).handler(async () => {
  const { supabase, requireStaffUser } = await serverDeps();
  await requireStaffUser();
  const { data, error } = await supabase
    .from("files")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return data as FileRow[];
});
