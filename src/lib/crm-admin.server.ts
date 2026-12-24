import { requireStaffUser } from "./auth-middleware.server";
import { rawCrmDatabase } from "./supabase.server";
import type {
  RecycleKind,
  ActivityEntry,
  RecycleEntry,
  VersionLabel,
} from "./crm-admin.types";
import { deleteFiles } from "./storage.server";

export async function archiveCrmItem(kind: RecycleKind, id: string) {
  await requireStaffUser();
  const { error } = await rawCrmDatabase().rpc("crm_archive", {
    p_kind: kind,
    p_id: id,
  });
  if (error) throw new Error(error.message);
}
export async function findActivity(input: {
  page: number;
  search: string;
  entity: string;
  action: string;
  actor: string;
  from?: string;
  to?: string;
}) {
  await requireStaffUser();
  const db = rawCrmDatabase();
  let query = db
    .from("crm_activity_log")
    .select("*", { count: "exact" })
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  if (input.search)
    query = query.ilike("label", `%${input.search.replace(/[%_]/g, "")}%`);
  if (input.entity !== "all") query = query.eq("entity_type", input.entity);
  if (input.action !== "all") query = query.eq("action", input.action);
  if (input.actor)
    query = query.ilike("actor_name", `%${input.actor.replace(/[%_]/g, "")}%`);
  if (input.from) query = query.gte("created_at", input.from);
  if (input.to) query = query.lt("created_at", input.to);
  const { data, error, count } = await query.range(
    (input.page - 1) * 25,
    input.page * 25 - 1,
  );
  if (error) throw new Error(error.message);
  return { items: (data ?? []) as ActivityEntry[], total: count ?? 0 };
}
export async function findRecycle(input: {
  page: number;
  kind: "all" | RecycleKind;
  search: string;
}) {
  await requireStaffUser();
  let query = rawCrmDatabase()
    .from("crm_recycle_entries")
    .select("*", { count: "exact" })
    .order("deleted_at", { ascending: false })
    .order("entity_id");
  if (input.kind !== "all") query = query.eq("kind", input.kind);
  if (input.search)
    query = query.ilike("label", `%${input.search.replace(/[%_]/g, "")}%`);
  const { data, error, count } = await query.range(
    (input.page - 1) * 25,
    input.page * 25 - 1,
  );
  if (error) throw new Error(error.message);
  return { items: (data ?? []) as RecycleEntry[], total: count ?? 0 };
}
export async function restoreCrmItem(kind: RecycleKind, id: string) {
  await requireStaffUser();
  const { error } = await rawCrmDatabase().rpc("crm_restore", {
    p_kind: kind,
    p_id: id,
  });
  if (error) throw new Error(error.message);
}
export async function purgeCrmItem(kind: RecycleKind, id: string) {
  await requireStaffUser();
  const { error } = await rawCrmDatabase().rpc("crm_purge", {
    p_kind: kind,
    p_id: id,
    p_early: true,
  });
  if (error) throw new Error(error.message);
  // Deletion is durable; the existing cron retries any object cleanup failures.
  await cleanupCrmObjects(20).catch((error) =>
    console.error("CRM object cleanup pending", error),
  );
}
export async function cleanupCrmObjects(limit = 100) {
  const db = rawCrmDatabase();
  const { data, error } = await db
    .from("crm_storage_cleanup")
    .select("id,bucket,path")
    .order("attempted_at", { ascending: true, nullsFirst: true })
    .order("id")
    .limit(limit);
  if (error) throw new Error(error.message);
  let cleaned = 0,
    failed = 0;
  for (const row of data ?? []) {
    try {
      if (row.bucket === "assignment-files") {
        const refs = await db
          .from("files")
          .select("id", { count: "exact", head: true })
          .eq("storage_path", row.path);
        if (refs.error) throw refs.error;
        // A different retained file may still refer to the same physical object.
        if (refs.count === null) throw new Error("Unknown reference count");
        if (refs.count === 0) await deleteFiles([row.path]);
      } else if (row.bucket === "secure-chat-deliveries") {
        const result = await db.storage.from(row.bucket).remove([row.path]);
        if (result.error) throw result.error;
      } else throw new Error("Unknown cleanup bucket");
      const done = await db
        .from("crm_storage_cleanup")
        .delete()
        .eq("id", row.id);
      if (done.error) throw done.error;
      cleaned++;
    } catch (e) {
      failed++;
      await db
        .from("crm_storage_cleanup")
        .update({ attempted_at: new Date().toISOString() })
        .eq("id", row.id);
      console.error("CRM storage cleanup retry", row.id, e);
    }
  }
  return { cleaned, failed };
}
export async function purgeExpiredCrmItems() {
  const db = rawCrmDatabase();
  const { data, error } = await db
    .from("crm_recycle_entries")
    .select("kind,entity_id")
    .lte("expires_at", new Date().toISOString())
    .order("purge_attempted_at", { ascending: true, nullsFirst: true })
    .order("expires_at")
    .limit(10);
  if (error) throw new Error(error.message);
  let purged = 0,
    failed = 0;
  for (const item of data ?? []) {
    const result = await db.rpc("crm_purge", {
      p_kind: item.kind,
      p_id: item.entity_id,
      p_early: false,
    });
    if (result.error) {
      failed++;
      await db
        .from("crm_recycle_entries")
        .update({ purge_attempted_at: new Date().toISOString() })
        .eq("kind", item.kind)
        .eq("entity_id", item.entity_id);
      console.error(
        "CRM recycle purge retry",
        item.entity_id,
        result.error.message,
      );
    } else purged++;
  }
  return { purged, failed, storage: await cleanupCrmObjects() };
}
export async function linkCrmVersion(input: {
  assignmentId: string;
  baseId: string;
  fileId: string;
  label: VersionLabel;
}) {
  await requireStaffUser();
  const { error } = await rawCrmDatabase().rpc("crm_link_version", {
    p_assignment: input.assignmentId,
    p_base: input.baseId,
    p_file: input.fileId,
    p_label: input.label,
  });
  if (error) throw new Error(error.message);
}
export async function makeCrmVersionCurrent(input: {
  assignmentId: string;
  fileId: string;
}) {
  await requireStaffUser();
  const { error } = await rawCrmDatabase().rpc("crm_make_current", {
    p_assignment: input.assignmentId,
    p_file: input.fileId,
  });
  if (error) throw new Error(error.message);
}
