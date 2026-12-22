import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const assignment = z.object({ assignmentId: z.string().uuid() });
const staged = assignment.extend({ uploadId: z.string().uuid() });
const request = assignment.extend({
  messageId: z.string().uuid(),
  token: z.string().min(6).max(500).optional(),
});

export const prepareSecureDelivery = createServerFn({ method: "POST" })
  .validator(assignment)
  .handler(async ({ data }) => {
    const { prepareDeliveryUpload } = await import("./secure-delivery.server");
    return prepareDeliveryUpload(data.assignmentId);
  });

export const inspectSecureDelivery = createServerFn({ method: "POST" })
  .validator(staged)
  .handler(async ({ data }) => {
    const { requireDeliveryAssignment, readStagedDelivery } =
      await import("./secure-delivery.server");
    const staff = await requireDeliveryAssignment(data.assignmentId);
    if (!staff) throw new Error("Unauthorized");
    const { bytes } = await readStagedDelivery(
      staff.id,
      data.assignmentId,
      data.uploadId,
    );
    const { inspectDeliveryPdf } = await import("./secure-delivery-pdf.server");
    return { pageCount: await inspectDeliveryPdf(bytes) };
  });

export const discardSecureDelivery = createServerFn({ method: "POST" })
  .validator(staged)
  .handler(async ({ data }) => {
    const { requireDeliveryAssignment, stagingPath, removeDeliveryObjects } =
      await import("./secure-delivery.server");
    const staff = await requireDeliveryAssignment(data.assignmentId);
    if (!staff) throw new Error("Unauthorized");
    await removeDeliveryObjects([
      stagingPath(staff.id, data.assignmentId, data.uploadId),
    ]);
    return { ok: true };
  });

export const sendSecureDelivery = createServerFn({ method: "POST" })
  .validator(
    staged
      .extend({
        fileName: z
          .string()
          .trim()
          .min(5)
          .max(255)
          .regex(/\.pdf$/i)
          .refine((name) => !/[\x00-\x1f\x7f/\\]/.test(name)),
        body: z.string().trim().max(3000).default(""),
        paid: z.boolean(),
        approved: z.boolean(),
      })
      .refine(
        (v) => !v.approved || v.paid,
        "Mark payment paid before approving download.",
      ),
  )
  .handler(async ({ data }) => {
    const delivery = await import("./secure-delivery.server");
    const { supabase } = await import("./supabase.server");
    const staff = await delivery.requireDeliveryAssignment(data.assignmentId);
    if (!staff) throw new Error("Unauthorized");
    const { path, bytes } = await delivery.readStagedDelivery(
      staff.id,
      data.assignmentId,
      data.uploadId,
    );
    const { renderDeliveryPreviews } =
      await import("./secure-delivery-pdf.server");
    const { pageCount, previews } = await renderDeliveryPreviews(bytes);
    const messageId = crypto.randomUUID();
    const uploaded: string[] = [];
    try {
      const original = delivery.originalPath(messageId);
      await delivery.uploadDeliveryObject(original, bytes, "application/pdf");
      uploaded.push(original);
      // Bound concurrent uploads for large documents. Wait for every upload
      // in a batch before cleanup so no in-flight write can become orphaned.
      for (let i = 0; i < previews.length; i += 4) {
        const results = await Promise.allSettled(
          previews.slice(i, i + 4).map(async (preview) => {
            const key = delivery.previewPath(messageId, preview.page);
            await delivery.uploadDeliveryObject(
              key,
              preview.bytes,
              "image/jpeg",
            );
            uploaded.push(key);
          }),
        );
        const failed = results.find((result) => result.status === "rejected");
        if (failed?.status === "rejected") throw failed.reason;
      }
    } catch (error) {
      await delivery.removeDeliveryObjects(uploaded);
      throw error;
    }

    const { error } = await supabase.rpc(
      "create_automatic_secure_chat_delivery",
      {
        p_message_id: messageId,
        p_assignment_id: data.assignmentId,
        p_staff_id: staff.id,
        p_staff_name: staff.name,
        p_body: data.body || "Secure file delivery",
        p_file_name: data.fileName,
        p_page_count: pageCount,
        p_paid: data.paid,
        p_approved: data.approved,
      },
    );
    // If the DB result is uncertain, leave objects private rather than risk
    // deleting assets belonging to a successfully committed message.
    if (error) throw error;
    await delivery.removeDeliveryObjects([path]);
    const { error: timelineError } = await supabase
      .from("timeline_events")
      .insert({
        assignment_id: data.assignmentId,
        event_type: "file_shared",
        description: `${staff.name} sent a secure file delivery (${data.fileName})`,
        actor_type: "staff",
        actor_name: staff.name,
        visibility: "shared",
      });
    if (timelineError)
      console.error("Secure delivery timeline:", timelineError.message);
    // Preserve the normal chat notification path without including protected URLs.
    try {
      const { data: a } = await supabase
        .from("assignments")
        .select("title, client_id, clients(name, email, client_token)")
        .eq("id", data.assignmentId)
        .maybeSingle();
      const client = a?.clients as unknown as {
        name: string;
        email: string | null;
        client_token: string;
      } | null;
      if (a && client) {
        const { notifyNewStaffMessage } =
          await import("./email-notifications.server");
        const { notifyClient } = await import("./push-notifications.server");
        await Promise.allSettled([
          notifyNewStaffMessage({
            assignmentId: data.assignmentId,
            clientName: client.name,
            clientEmail: client.email,
            clientToken: client.client_token,
            assignmentTitle: a.title,
          }),
          notifyClient(a.client_id, data.assignmentId, {
            title: `New message from ${staff.name}`,
            body: "A secure PDF delivery is available in your chat",
            tag: `client-message-${data.assignmentId}`,
            category: "file",
          }),
        ]);
      }
    } catch (error) {
      console.error("Secure delivery notifications failed", error);
    }
    return { ok: true };
  });

export const updateSecureDelivery = createServerFn({ method: "POST" })
  .validator(
    assignment.extend({
      messageId: z.string().uuid(),
      action: z.enum(["mark_paid", "mark_unpaid", "approve", "revoke"]),
    }),
  )
  .handler(async ({ data }) => {
    const { requireDelivery } = await import("./secure-delivery.server");
    const { supabase } = await import("./supabase.server");
    const { staff } = await requireDelivery(data.assignmentId, data.messageId);
    if (!staff) throw new Error("Unauthorized");
    // Separate actions prevent a stale approval UI from accidentally marking
    // payment paid again after a different staff member revoked payment.
    const changes =
      data.action === "mark_paid"
        ? { paid: true }
        : data.action === "mark_unpaid"
          ? { paid: false, approved: false }
          : data.action === "approve"
            ? { approved: true }
            : { approved: false };
    let query = supabase
      .from("secure_chat_deliveries")
      .update({
        ...changes,
        updated_by: staff.id,
        updated_at: new Date().toISOString(),
      })
      .eq("message_id", data.messageId);
    if (data.action === "approve") query = query.eq("paid", true);
    const { data: updated, error } = await query
      .select("paid, approved")
      .maybeSingle();
    if (error) throw error;
    if (!updated)
      throw new Error("Mark payment paid before approving download.");
    await supabase.from("timeline_events").insert({
      assignment_id: data.assignmentId,
      event_type: "file_shared",
      description: `${staff.name} updated secure delivery: ${updated.paid ? "paid" : "unpaid"}, ${updated.approved ? "approved" : "locked"}`,
      actor_type: "staff",
      actor_name: staff.name,
      visibility: "internal",
    });
    return { ok: true };
  });

export const previewSecureDelivery = createServerFn({ method: "POST" })
  .validator(request.extend({ page: z.number().int().positive() }))
  .handler(async ({ data }) => {
    const { getDeliveryPreviewUrl } = await import("./secure-delivery.server");
    return getDeliveryPreviewUrl(
      data.assignmentId,
      data.messageId,
      data.page,
      data.token,
    );
  });

export const downloadSecureDelivery = createServerFn({ method: "POST" })
  .validator(
    request.extend({
      disposition: z.enum(["download", "inline"]).default("download"),
    }),
  )
  .handler(async ({ data }) => {
    const { getDeliveryOriginalUrl } = await import("./secure-delivery.server");
    return getDeliveryOriginalUrl(
      data.assignmentId,
      data.messageId,
      data.token,
      data.disposition,
    );
  });
