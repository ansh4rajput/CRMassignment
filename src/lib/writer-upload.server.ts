import { z } from "zod";
import { supabase, rawCrmDatabase } from "@/lib/supabase.server";
import * as storage from "@/lib/storage.server";
import * as writerAuth from "@/lib/writerFun/writer-auth.server";
import {
  MAX_CHAT_FILE_SIZE,
  MAX_MARKS_FILE_SIZE,
  MAX_STANDARD_FILE_SIZE,
  SUPABASE_SAFE_FILE_SIZE,
} from "@/lib/chat-limits";

const baseSchema = z.object({
  assignmentId: z.string().uuid(),
  writerToken: z.string().min(20),
  fileName: z.string().trim().min(1).max(500),
  fileSize: z.number().int().positive().max(MAX_CHAT_FILE_SIZE),
  mimeType: z.string().max(250).nullable(),
  submissionType: z.enum(["draft", "revision", "final"]).optional(),
  reportedWordCount: z.number().int().positive().max(10_000_000).optional(),
  promptChecked: z.boolean().optional(),
  aiContentRemoved: z.boolean().optional(),
  propertiesRemoved: z.boolean().optional(),
  figuresSourced: z.boolean().optional(),
  justification: z.string().trim().max(2000).optional(),
});

const screenshotSchema = z.object({
  storagePath: z.string().min(1).max(1200),
  fileName: z.string().trim().min(1).max(500),
  fileSize: z.number().int().positive().max(MAX_MARKS_FILE_SIZE),
  mimeType: z.string().max(250).nullable(),
});

const requestSchema = z.discriminatedUnion("action", [
  baseSchema.extend({
    action: z.literal("prepare"),
  }),
  baseSchema.extend({
    action: z.literal("finalize"),
    storagePath: z.string().min(1).max(1200),
    screenshots: z.array(screenshotSchema).optional(),
  }),
]);

type UploadMode = "submission" | "chat";

function errorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object" && "message" in error) {
    return String(error.message);
  }
  return "Writer upload failed";
}

async function requireWriterAccess(writerToken: string, assignmentId: string) {
  const { data: writer, error: writerError } = await supabase
    .from("writers")
    .select("id, name, status, portal_password_hash")
    .eq("portal_token_hash", writerAuth.hashWriterPortalToken(writerToken))
    .maybeSingle();

  if (writerError) throw writerError;

  if (!writer || writer.status !== "active") {
    throw new Error("Invalid or disabled Writer link");
  }

  if (writer.portal_password_hash && !(await writerAuth.hasValidWriterPortalSession(writer.id))) {
    throw new Error("Writer Portal session has expired");
  }

  const { data: assignment, error: assignmentError } = await supabase
    .from("assignments")
    .select("id")
    .eq("id", assignmentId)
    .eq("assigned_writer_id", writer.id)
    .maybeSingle();

  if (assignmentError) throw assignmentError;

  if (!assignment) {
    throw new Error("Assignment not found or no longer assigned to you");
  }

  return writer;
}

export async function handleWriterDirectUpload(request: Request, mode: UploadMode) {
  const pathsToClean: string[] = [];

  try {
    const parsed = requestSchema.safeParse(await request.json());

    if (!parsed.success) {
      return new Response(parsed.error.issues[0]?.message ?? "Invalid upload request", {
        status: 400,
      });
    }

    const input = parsed.data;

    const maximumSize = mode === "chat" ? MAX_CHAT_FILE_SIZE : MAX_STANDARD_FILE_SIZE;

    if (input.fileSize > maximumSize) {
      const limit = mode === "chat" ? "1 GB chat" : "500 MB";
      return new Response(`${input.fileName} exceeds the ${limit} upload limit`, {
        status: 400,
      });
    }

    const writer = await requireWriterAccess(input.writerToken, input.assignmentId);

    const complianceAnswered =
      input.promptChecked !== undefined &&
      input.aiContentRemoved !== undefined &&
      input.propertiesRemoved !== undefined &&
      input.figuresSourced !== undefined;

    if (mode === "submission" && input.action === "finalize") {
      if (!input.submissionType || !input.reportedWordCount) {
        return new Response("Select a submission type and enter the file word count", {
          status: 400,
        });
      }

      if (!complianceAnswered) {
        return new Response("Answer all compliance questions before submitting", { status: 400 });
      }

      if (!input.screenshots || input.screenshots.length === 0) {
        return new Response("Attach at least one marks file before submitting", { status: 400 });
      }
    }

    if (mode === "chat" && input.action === "finalize" && !complianceAnswered) {
      return new Response("Answer all compliance questions before attaching this file", {
        status: 400,
      });
    }

    if (input.action === "prepare") {
      const provider: storage.StorageProvider =
        input.fileSize > SUPABASE_SAFE_FILE_SIZE ? "r2" : "supabase";

      const storagePath = storage.buildStoragePath(
        input.assignmentId,
        "writer",
        input.fileName,
        provider,
      );

      return Response.json(await storage.createSignedUploadUrl(storagePath, input.mimeType));
    }

    if (
      !storage.storagePathBelongsToAssignmentActor(input.storagePath, input.assignmentId, "writer")
    ) {
      return new Response("Invalid upload path", {
        status: 400,
      });
    }

    if (
      input.screenshots?.some(
        (screenshot) =>
          !storage.storagePathBelongsToAssignmentActor(
            screenshot.storagePath,
            input.assignmentId,
            "writer",
          ),
      )
    ) {
      return new Response("Invalid screenshot upload path", {
        status: 400,
      });
    }

    const { data: existing, error: existingError } = await rawCrmDatabase()
      .from("files")
      .select("id, file_name, file_size, mime_type, crm_hidden, uploaded_by_writer_id")
      .eq("storage_path", input.storagePath)
      .maybeSingle();

    if (existingError) throw existingError;

    if (existing) {
      if (existing.crm_hidden || existing.uploaded_by_writer_id !== writer.id) return new Response("File unavailable", {status:409});
      const {crm_hidden: _hidden, uploaded_by_writer_id: _owner, ...visibleFile}=existing;
      return Response.json(
        mode === "submission"
          ? {
              ok: true,
              file: visibleFile,
            }
          : visibleFile,
      );
    }

    const info = await storage.getFileInfo(input.storagePath);

    if (info.size != null && info.size !== input.fileSize) {
      pathsToClean.push(input.storagePath);
      throw new Error("Uploaded file size does not match the selected file");
    }

    pathsToClean.push(input.storagePath);

    const { data: fileRow, error: fileError } = await supabase
      .from("files")
      .insert({
        assignment_id: input.assignmentId,
        uploader_type: "writer",
        uploader_name: writer.name,
        uploaded_by_writer_id: writer.id,
        file_name: input.fileName,
        storage_path: input.storagePath,
        file_size: input.fileSize,
        mime_type: input.mimeType || info.contentType,
        visibility: "internal",
        submission_type: mode === "submission" ? input.submissionType : null,
        reported_word_count: mode === "submission" ? input.reportedWordCount : null,
        prompt_checked: input.promptChecked ?? null,
        ai_content_removed: input.aiContentRemoved ?? null,
        properties_removed: input.propertiesRemoved ?? null,
        figures_sourced: input.figuresSourced ?? null,
        justification: mode === "submission" ? input.justification : null,
      })
      .select(mode === "submission" ? "*" : "id, file_name, file_size, mime_type")
      .single();

    if (fileError) throw fileError;

    const fileId = (fileRow as unknown as { id: string }).id;
    const screenshotIds: string[] = [];

    if (mode === "submission" && input.screenshots) {
      for (const screenshot of input.screenshots) {
        const refs=await rawCrmDatabase().from("files").select("id",{count:"exact",head:true}).eq("storage_path",screenshot.storagePath);
        if(refs.error || refs.count!==0) throw new Error("Screenshot already finalized or unavailable");
        pathsToClean.push(screenshot.storagePath);

        const screenshotInfo = await storage.getFileInfo(screenshot.storagePath);

        const { data: screenshotRow, error: screenshotError } = await supabase
          .from("files")
          .insert({
            assignment_id: input.assignmentId,
            uploader_type: "writer",
            uploader_name: writer.name,
            uploaded_by_writer_id: writer.id,
            file_name: screenshot.fileName,
            storage_path: screenshot.storagePath,
            file_size: screenshot.fileSize ?? screenshotInfo.size ?? 0,
            mime_type: screenshot.mimeType || screenshotInfo.contentType,
            visibility: "internal",
            related_submission_id: fileId,
          })
          .select("id")
          .single();

        if (screenshotError) throw screenshotError;

        screenshotIds.push(screenshotRow.id);
      }
    }

    pathsToClean.length = 0;

    await supabase.from("timeline_events").insert({
      assignment_id: input.assignmentId,
      event_type: mode === "submission" ? "writer_submission" : "writer_chat_attachment",
      description:
        mode === "submission"
          ? `${writer.name} submitted ${input.fileName}`
          : `${writer.name} attached ${input.fileName} in the private writer chat`,
      actor_type: "writer",
      actor_name: writer.name,
      visibility: "internal",
    });

    if (mode === "submission") {
      const { data: message, error: messageError } = await supabase
        .from("assignment_writer_messages")
        .insert({
          assignment_id: input.assignmentId,
          writer_id: writer.id,
          sender_type: "writer",
          sender_id: writer.id,
          sender_name: writer.name,
          body: `Submitted a ${input.submissionType ?? "file"}: ${input.fileName}`,
          file_id: fileId,
        })
        .select("id")
        .single();

      if (messageError) {
        console.error("Failed to post writer submission chat message", messageError);
      } else if (message && screenshotIds.length > 0) {
        const { error: junctionError } = await supabase.from("writer_message_files").insert(
          screenshotIds.map((id) => ({
            message_id: message.id,
            file_id: id,
          })),
        );

        if (junctionError) {
          console.error("Failed to attach submission screenshots to chat", junctionError);
        }
      }
    }

    return Response.json(
      mode === "submission"
        ? {
            ok: true,
            file: fileRow,
          }
        : fileRow,
    );
  } catch (error) {
    if (pathsToClean.length > 0) {
      for(const path of pathsToClean) {
        try {
          const refs=await rawCrmDatabase().from("files").select("id",{count:"exact",head:true}).eq("storage_path",path);
          if(!refs.error && refs.count===0) await storage.deleteFiles([path]).catch(()=>undefined);
        } catch { /* keep the retained object private */ }
      }
    }

    console.error(`Writer ${mode} upload failed:`, error);

    return new Response(errorMessage(error), {
      status: 500,
    });
  }
}
