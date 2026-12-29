import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  DELIVERY_FILE_TYPES,
  MAX_DELIVERY_FILES,
  MAX_DELIVERY_PAGES,
  deliveryFileFormat,
} from "./secure-delivery";

const assignment = z.object({ assignmentId: z.string().uuid() });
const format = z.enum(["pdf", "doc", "docx", "ppt", "pptx"]);
const stagedFile = z.object({ uploadId: z.string().uuid(), format });
const staged = assignment.merge(stagedFile);
const request = assignment.extend({
  messageId: z.string().uuid(),
  fileId: z.string().uuid(),
  token: z.string().min(6).max(500).optional(),
});

export const prepareSecureDelivery = createServerFn({ method: "POST" })
  .validator(assignment.extend({ format }))
  .handler(async ({ data }) => {
    const { prepareDeliveryUpload } = await import("./secure-delivery.server");
    return prepareDeliveryUpload(data.assignmentId, data.format);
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
      data.format,
    );
    if (data.format !== "pdf") {
      const { validateOfficeFile } = await import("./secure-delivery-office.server");
      await validateOfficeFile(bytes, data.format);
      return { pageCount: null };
    }
    const { inspectDeliveryPdf } = await import("./secure-delivery-pdf.server");
    return { pageCount: await inspectDeliveryPdf(bytes) };
  });

export const discardSecureDelivery = createServerFn({ method: "POST" })
  .validator(assignment.extend({ files: z.array(stagedFile).min(1).max(MAX_DELIVERY_FILES) }))
  .handler(async ({ data }) => {
    const { requireDeliveryAssignment, stagingPath, removeDeliveryObjects } =
      await import("./secure-delivery.server");
    const staff = await requireDeliveryAssignment(data.assignmentId);
    if (!staff) throw new Error("Unauthorized");
    await removeDeliveryObjects(
      data.files.map(({ uploadId, format }) =>
        stagingPath(staff.id, data.assignmentId, uploadId, format),
      ),
    );
    return { ok: true };
  });

export const sendSecureDelivery = createServerFn({ method: "POST" })
  .validator(
    assignment
      .extend({
        files: z
          .array(
            stagedFile
              .extend({ fileName: z.string().max(255) })
              .refine(
                (file) => deliveryFileFormat(file.fileName) === file.format,
                "Choose a valid PDF, Word, or PowerPoint filename.",
              ),
          )
          .min(1)
          .max(MAX_DELIVERY_FILES)
          .refine(
            (files) => new Set(files.map((file) => file.uploadId)).size === files.length,
            "Each upload can only be attached once.",
          ),
        body: z.string().trim().max(3000).default(""),
        paid: z.boolean(),
        approved: z.boolean(),
      })
      .refine((v) => !v.approved || v.paid, "Mark payment paid before approving download."),
  )
  .handler(async ({ data }) => {
    const delivery = await import("./secure-delivery.server");
    const { supabase } = await import("./supabase.server");
    const staff = await delivery.requireDeliveryAssignment(data.assignmentId);
    if (!staff) throw new Error("Unauthorized");
    const messageId = crypto.randomUUID();
    const uploaded: string[] = [];
    const stagedPaths: string[] = [];
    const files = [];
    let pdfPages = 0;
    try {
      // Process one original at a time to bound memory usage with large files.
      for (const file of data.files) {
        const { path, bytes } = await delivery.readStagedDelivery(
          staff.id,
          data.assignmentId,
          file.uploadId,
          file.format,
        );
        const id = crypto.randomUUID();
        let pageCount: number | null = null;
        if (file.format === "pdf") {
          const { renderDeliveryPreviews } = await import("./secure-delivery-pdf.server");
          const { pageCount: count, previews } = await renderDeliveryPreviews(
            bytes,
            MAX_DELIVERY_PAGES - pdfPages,
          );
          pageCount = count;
          pdfPages += count;
          // Wait for all in-flight uploads before cleanup on a partial failure.
          for (let i = 0; i < previews.length; i += 4) {
            const results = await Promise.allSettled(
              previews.slice(i, i + 4).map(async (preview) => {
                const key = delivery.previewPath(messageId, id, preview.page);
                uploaded.push(key);
                await delivery.uploadDeliveryObject(key, preview.bytes, "image/jpeg");
              }),
            );
            const failed = results.find((result) => result.status === "rejected");
            if (failed?.status === "rejected") throw failed.reason;
          }
        } else {
          const { validateOfficeFile } = await import("./secure-delivery-office.server");
          await validateOfficeFile(bytes, file.format);
        }
        const original = delivery.originalPath(messageId, id, file.format);
        uploaded.push(original);
        await delivery.uploadDeliveryObject(original, bytes, DELIVERY_FILE_TYPES[file.format]);
        stagedPaths.push(path);
        files.push({
          id,
          file_name: file.fileName.trim(),
          format: file.format,
          page_count: pageCount,
        });
      }
    } catch (error) {
      await delivery.removeDeliveryObjects(uploaded);
      throw error;
    }

    const { error } = await supabase.rpc("create_secure_chat_delivery_batch", {
      p_message_id: messageId,
      p_assignment_id: data.assignmentId,
      p_staff_id: staff.id,
      p_staff_name: staff.name,
      p_body: data.body || "Secure file delivery",
      p_files: files,
      p_paid: data.paid,
      p_approved: data.approved,
    });
    // If the DB result is uncertain, leave objects private rather than risk
    // deleting assets belonging to a successfully committed message.
    if (error) throw error;
    await delivery
      .removeDeliveryObjects(stagedPaths)
      .catch((err: unknown) => console.error("Secure delivery staging cleanup failed:", err));
    const { error: timelineError } = await supabase.from("timeline_events").insert({
      assignment_id: data.assignmentId,
      event_type: "file_shared",
      description: `${staff.name} sent ${files.length} ${files.length === 1 ? "secure file" : "secure files"} in chat`,
      actor_type: "staff",
      actor_name: staff.name,
      visibility: "shared",
    });
    if (timelineError) console.error("Secure delivery timeline:", timelineError.message);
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
        const { notifyNewStaffMessage } = await import("./email-notifications.server");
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
            body: "A secure file delivery is available in your chat",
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
    const { data: updated, error } = await query.select("paid, approved").maybeSingle();
    if (error) throw error;
    if (!updated) throw new Error("Mark payment paid before approving download.");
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
      data.fileId,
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
      data.fileId,
      data.token,
      data.disposition,
    );
  });
