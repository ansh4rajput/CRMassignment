import { z } from "zod";
import { identifyCrmStaff } from "./crm-request.server";
import { supabase, rawCrmDatabase } from "@/lib/supabase.server";
import * as storage from "@/lib/storage.server";
import {
  MAX_CHAT_FILE_SIZE,
  MAX_STANDARD_FILE_SIZE,
  SUPABASE_SAFE_FILE_SIZE,
} from "@/lib/chat-limits";

const baseSchema = z.object({
  assignmentId: z.string().uuid(),
  fileName: z.string().trim().min(1).max(500),
  fileSize: z.number().int().positive().max(MAX_CHAT_FILE_SIZE),
  mimeType: z.string().max(250).nullable(),
  visibility: z.enum(["shared", "internal"]).default("shared"),
  clientToken: z.string().min(20).optional(),
  uploadPurpose: z.enum(["file", "chat"]).default("file"),
});

const requestSchema = z.discriminatedUnion("action", [
  baseSchema.extend({
    action: z.literal("prepare"),
  }),
  baseSchema.extend({
    action: z.literal("finalize"),
    storagePath: z.string().min(1).max(1200),
  }),
]);

function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    return String(error.message);
  }
  return "Upload failed";
}

async function resolveUploader(clientToken: string | undefined, assignmentId: string) {
  if (clientToken) {
    const { data: client } = await supabase
      .from("clients")
      .select("id, name")
      .eq("client_token", clientToken)
      .maybeSingle();

    if (!client) {
      throw new Response("Invalid or expired link", {
        status: 403,
      });
    }

    const { data: assignment } = await supabase
      .from("assignments")
      .select("id")
      .eq("id", assignmentId)
      .eq("client_id", client.id)
      .maybeSingle();

    if (!assignment) {
      throw new Response("Assignment not found", {
        status: 404,
      });
    }

    return {
      uploaderType: "client" as const,
      uploaderName: client.name,
    };
  }

  const { readSessionCookie, findValidSession } = await import("@/lib/auth.server");
  const token = readSessionCookie();
  const staffUser = token ? await findValidSession(token) : null;

  if (!staffUser) {
    throw new Response("Unauthorized", {
      status: 401,
    });
  }

  identifyCrmStaff(staffUser.id);
  const {data: assignment,error} = await supabase.from("assignments").select("id").eq("id",assignmentId).maybeSingle();
  if(error || !assignment) throw new Response("Assignment unavailable", {status:404});
  return {
    uploaderType: "staff" as const,
    uploaderName: staffUser.name,
  };
}

export async function handleStaffDirectUpload(request: Request) {
  const pathsToClean: string[] = [];

  try {
    const parsed = requestSchema.safeParse(await request.json());

    if (!parsed.success) {
      return new Response(parsed.error.issues[0]?.message ?? "Invalid upload request", {
        status: 400,
      });
    }

    const input = parsed.data;

    const maximumSize =
      input.uploadPurpose === "chat" ? MAX_CHAT_FILE_SIZE : MAX_STANDARD_FILE_SIZE;

    if (input.fileSize > maximumSize) {
      const limit = input.uploadPurpose === "chat" ? "1 GB chat" : "500 MB";
      return new Response(`${input.fileName} exceeds the ${limit} upload limit`, {
        status: 400,
      });
    }

    const { uploaderType, uploaderName } = await resolveUploader(
      input.clientToken,
      input.assignmentId,
    );

    if (input.action === "prepare") {
      const provider: storage.StorageProvider =
        input.fileSize > SUPABASE_SAFE_FILE_SIZE ? "r2" : "supabase";

      const storagePath = storage.buildStoragePath(
        input.assignmentId,
        uploaderType,
        input.fileName,
        provider,
      );

      return Response.json(await storage.createSignedUploadUrl(storagePath, input.mimeType));
    }

    if (
      !storage.storagePathBelongsToAssignmentActor(
        input.storagePath,
        input.assignmentId,
        uploaderType,
      )
    ) {
      return new Response("Invalid upload path", {
        status: 400,
      });
    }

    const existing = await rawCrmDatabase().from("files").select("id",{count:"exact",head:true}).eq("storage_path",input.storagePath);
    if(existing.error) throw existing.error;
    if(existing.count) return new Response("File has already been finalized", {status:409});
    const info = await storage.getFileInfo(input.storagePath);

    if (info.size != null && info.size !== input.fileSize) {
      pathsToClean.push(input.storagePath);
      throw new Error("Uploaded file size does not match the selected file");
    }

    pathsToClean.push(input.storagePath);

    const { data: fileRow, error } = await supabase
      .from("files")
      .insert({
        assignment_id: input.assignmentId,
        uploader_type: uploaderType,
        uploader_name: uploaderName,
        file_name: input.fileName,
        storage_path: input.storagePath,
        file_size: input.fileSize,
        mime_type: input.mimeType || info.contentType,
        visibility: input.visibility,
      })
      .select("id, created_at")
      .single();

    if (error) throw error;

    pathsToClean.length = 0;

    await supabase.from("timeline_events").insert({
      assignment_id: input.assignmentId,
      event_type: "file_uploaded",
      description: `${uploaderName} uploaded ${input.fileName}`,
      actor_type: uploaderType,
      actor_name: uploaderName,
      visibility: input.visibility,
    });

    return Response.json({
      id: fileRow.id,
      assignmentId: input.assignmentId,
      fileName: input.fileName,
      storagePath: input.storagePath,
      fileSize: input.fileSize,
      mimeType: input.mimeType,
      uploaderType,
      uploaderName,
      visibility: input.visibility,
      createdAt: fileRow.created_at,
    });
  } catch (error) {
    if (pathsToClean.length > 0) {
      for(const path of pathsToClean) {
        try {
          const refs=await rawCrmDatabase().from("files").select("id",{count:"exact",head:true}).eq("storage_path",path);
          if(!refs.error && refs.count===0) await storage.deleteFiles([path]).catch(()=>undefined);
        } catch { /* keep object private when reference check fails */ }
      }
    }

    if (error instanceof Response) return error;

    console.error("Staff/client upload failed:", error);

    return new Response(errorMessage(error), {
      status: 500,
    });
  }
}
