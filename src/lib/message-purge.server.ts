import { supabase } from "@/lib/supabase.server";

export async function purgeExpiredWriterMessages(now = new Date()) {
  const { count, error } = await supabase
    .from("assignment_writer_messages")
    .delete({ count: "exact" })
    .eq("sender_type", "writer")
    .eq("deleted_by_type", "writer")
    .not("deleted_at", "is", null)
    .not("purge_after", "is", null)
    .lte("purge_after", now.toISOString());
  if (error) throw error;
  return { purged: count ?? 0 };
}

export async function handleMessagePurgeRequest(request: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) {
    console.error("Message purge cron is not configured: missing CRON_SECRET");
    return Response.json({ ok: false, error: "Cron is not configured" }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await purgeExpiredWriterMessages();
    const recycle = await (await import("./crm-admin.server")).purgeExpiredCrmItems();
    return Response.json({ ok: recycle.failed === 0 && recycle.storage.failed === 0, ...result, recycle }, { headers: { "cache-control": "no-store" } });
  } catch (caught) {
    console.error("Expired writer message purge failed", caught);
    return Response.json(
      { ok: false, error: "Message purge failed" },
      { status: 500, headers: { "cache-control": "no-store" } },
    );
  }
}
