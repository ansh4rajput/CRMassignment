import { z } from "zod";

const MAX_SUPPORT_FILE_SIZE = 25 * 1024 * 1024;
const baseSchema = z.object({
  fileName: z.string().trim().min(1).max(500),
  fileSize: z.number().int().positive().max(MAX_SUPPORT_FILE_SIZE),
  mimeType: z.string().max(250).nullable(),
  token: z.string().min(20).max(200).optional(),
  partnerId: z.string().uuid().optional(),
});
const schema = z.discriminatedUnion("action", [
  baseSchema.extend({ action: z.literal("prepare") }),
  baseSchema.extend({ action: z.literal("finalize"), storagePath: z.string().min(1).max(1200) }),
]);

function safeName(fileName: string) {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export async function handlePartnerSupportUpload(request: Request) {
  const storagePaths: string[] = [];
  try {
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success) {
      return new Response(parsed.error.issues[0]?.message ?? "Invalid upload request", {
        status: 400,
      });
    }
    const input = parsed.data;
    const [{ supabase }, storage] = await Promise.all([
      import("@/lib/supabase.server"),
      import("@/lib/storage.server"),
    ]);

    let partnerId: string;
    let uploaderType: "partner" | "staff";
    if (input.token) {
      const { requirePartnerAccess } =
        await import("@/features/partner-support/partner-support.functions");
      partnerId = (await requirePartnerAccess(input.token)).id;
      uploaderType = "partner";
    } else {
      const { requireStaffUser } = await import("@/lib/auth-middleware.server");
      await requireStaffUser();
      if (!input.partnerId) throw new Error("Partner is required");
      const { data: partner } = await supabase
        .from("commission_partners")
        .select("id")
        .eq("id", input.partnerId)
        .maybeSingle();
      if (!partner) throw new Error("Commission Partner not found");
      partnerId = partner.id;
      uploaderType = "staff";
    }

    const expectedPrefix = `partner-support/${partnerId}/${uploaderType}/`;
    if (input.action === "prepare") {
      const storagePath = `${expectedPrefix}${Date.now()}-${crypto.randomUUID()}-${safeName(input.fileName)}`;
      return Response.json(await storage.createSignedUploadUrl(storagePath));
    }
    if (!input.storagePath.startsWith(expectedPrefix)) {
      return new Response("Invalid upload path", { status: 400 });
    }

    const info = await storage.getFileInfo(input.storagePath);
    if (info.size != null && info.size !== input.fileSize) {
      storagePaths.push(input.storagePath);
      throw new Error("Uploaded file size does not match the selected file");
    }
    storagePaths.push(input.storagePath);
    const { data: attachment, error } = await supabase
      .from("partner_support_attachments")
      .insert({
        partner_id: partnerId,
        uploader_type: uploaderType,
        file_name: input.fileName,
        storage_path: input.storagePath,
        file_size: input.fileSize,
        mime_type: input.mimeType || info.contentType,
      })
      .select("id, file_name, file_size, mime_type")
      .single();
    if (error) throw error;
    storagePaths.length = 0;
    return Response.json(attachment);
  } catch (error) {
    if (storagePaths.length > 0) {
      const storage = await import("@/lib/storage.server");
      await storage.deleteFiles(storagePaths).catch(() => undefined);
    }
    console.error("Partner support upload failed", error);
    return new Response(error instanceof Error ? error.message : "Upload failed", { status: 500 });
  }
}
