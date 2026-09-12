import { MAX_CHAT_FILE_SIZE, MAX_MARKS_FILE_SIZE, MAX_STANDARD_FILE_SIZE } from "@/lib/chat-limits";

type UploadResult = {
  id: string;
  file_name: string;
  file_size: number;
  mime_type: string | null;
};

type PreparedUpload = {
  signedUrl: string;
  storagePath: string;
  storageProvider?: "supabase" | "r2";
  uploadMode?: "supabase-form" | "raw-put";
};

async function responseMessage(response: Response, fallback: string) {
  const text = await response.text().catch(() => "");
  if (!text) return fallback;

  try {
    const parsed = JSON.parse(text) as {
      message?: string;
      error?: string;
    };

    return parsed.message || parsed.error || fallback;
  } catch {
    return text;
  }
}

async function uploadPreparedFile(prepared: PreparedUpload, file: File | Blob, fileName: string) {
  if (prepared.uploadMode === "raw-put" || prepared.storageProvider === "r2") {
    const uploadResponse = await fetch(prepared.signedUrl, {
      method: "PUT",
      headers: {
        "Content-Type": file.type || "application/octet-stream",
      },
      body: file,
    });

    if (!uploadResponse.ok) {
      throw new Error(await responseMessage(uploadResponse, "Cloudflare R2 upload failed"));
    }

    return;
  }

  const uploadBody = new FormData();
  uploadBody.append("cacheControl", "3600");
  uploadBody.append("", file, fileName);

  const uploadResponse = await fetch(prepared.signedUrl, {
    method: "PUT",
    headers: {
      "x-upsert": "false",
    },
    body: uploadBody,
  });

  if (!uploadResponse.ok) {
    throw new Error(await responseMessage(uploadResponse, "Supabase file upload failed"));
  }
}

async function prepareAndUpload(
  endpoint: "/api/writer-upload" | "/api/writer-chat-upload",
  assignmentId: string,
  writerToken: string,
  file: File | Blob,
  fileName: string,
) {
  const prepareResponse = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      action: "prepare",
      assignmentId,
      writerToken,
      fileName,
      fileSize: file.size,
      mimeType: file.type || null,
    }),
  });

  if (!prepareResponse.ok) {
    throw new Error(await responseMessage(prepareResponse, "Unable to prepare upload"));
  }

  const prepared = (await prepareResponse.json()) as PreparedUpload;

  await uploadPreparedFile(prepared, file, fileName);

  return prepared.storagePath;
}

export async function uploadWriterFileDirect(input: {
  endpoint: "/api/writer-upload" | "/api/writer-chat-upload";
  assignmentId: string;
  writerToken: string;
  file: File;
  submissionType?: "draft" | "revision" | "final";
  reportedWordCount?: number;
  promptChecked?: boolean;
  aiContentRemoved?: boolean;
  propertiesRemoved?: boolean;
  figuresSourced?: boolean;
  justification?: string;
  marksFiles?: (File | Blob)[];
}): Promise<UploadResult> {
  if (input.file.size === 0) {
    throw new Error("The selected file is empty");
  }

  const isChatUpload = input.endpoint === "/api/writer-chat-upload";
  const maximumSize = isChatUpload ? MAX_CHAT_FILE_SIZE : MAX_STANDARD_FILE_SIZE;

  if (input.file.size > maximumSize) {
    throw new Error(
      `${input.file.name} exceeds the ${isChatUpload ? "1 GB chat" : "500 MB"} upload limit`,
    );
  }

  if (input.marksFiles?.some((file) => file.size > MAX_MARKS_FILE_SIZE)) {
    throw new Error("Marks file exceeds the 10 MB upload limit");
  }

  const storagePath = await prepareAndUpload(
    input.endpoint,
    input.assignmentId,
    input.writerToken,
    input.file,
    input.file.name,
  );

  const screenshots: Array<{
    storagePath: string;
    fileName: string;
    fileSize: number;
    mimeType: string | null;
  }> = [];

  for (const marksFile of input.marksFiles ?? []) {
    const fileName =
      marksFile instanceof File ? marksFile.name : `marks-screenshot-${Date.now()}.png`;

    const marksStoragePath = await prepareAndUpload(
      input.endpoint,
      input.assignmentId,
      input.writerToken,
      marksFile,
      fileName,
    );

    screenshots.push({
      storagePath: marksStoragePath,
      fileName,
      fileSize: marksFile.size,
      mimeType: marksFile.type || null,
    });
  }

  const finalizeResponse = await fetch(input.endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      action: "finalize",
      assignmentId: input.assignmentId,
      writerToken: input.writerToken,
      fileName: input.file.name,
      fileSize: input.file.size,
      mimeType: input.file.type || null,
      submissionType: input.submissionType,
      reportedWordCount: input.reportedWordCount,
      promptChecked: input.promptChecked,
      aiContentRemoved: input.aiContentRemoved,
      propertiesRemoved: input.propertiesRemoved,
      figuresSourced: input.figuresSourced,
      justification: input.justification,
      storagePath,
      screenshots,
    }),
  });

  if (!finalizeResponse.ok) {
    throw new Error(await responseMessage(finalizeResponse, "Unable to save upload record"));
  }

  const finalized = (await finalizeResponse.json()) as {
    file?: UploadResult;
  } & UploadResult;

  return finalized.file ?? finalized;
}
