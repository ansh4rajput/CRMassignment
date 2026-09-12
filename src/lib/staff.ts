async function responseMessage(response: Response, fallback: string) {
  const text = await response.text().catch(() => "");
  if (!text) return fallback;
  try {
    const parsed = JSON.parse(text) as { message?: string; error?: string };
    return parsed.message || parsed.error || fallback;
  } catch {
    return text;
  }
}

type PreparedUpload = {
  signedUrl: string;
  storagePath: string;
  storageProvider?: "supabase" | "r2";
  uploadMode?: "supabase-form" | "raw-put";
};

async function uploadPreparedFile(prepared: PreparedUpload, file: File) {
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
  uploadBody.append("", file, file.name);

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

export async function uploadStaffFile(
  assignmentId: string,
  file: File,
  visibility: "shared" | "internal" = "shared",
  uploadPurpose: "file" | "chat" = "file",
) {
  const prepareResponse = await fetch("/api/upload", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      action: "prepare",
      assignmentId,
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type || null,
      visibility,
      uploadPurpose,
    }),
  });

  if (!prepareResponse.ok) {
    throw new Error(await responseMessage(prepareResponse, "Unable to prepare upload"));
  }

  const prepared = (await prepareResponse.json()) as PreparedUpload;

  await uploadPreparedFile(prepared, file);

  const finalizeResponse = await fetch("/api/upload", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      action: "finalize",
      assignmentId,
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type || null,
      visibility,
      uploadPurpose,
      storagePath: prepared.storagePath,
    }),
  });

  if (!finalizeResponse.ok) {
    throw new Error(await responseMessage(finalizeResponse, "Unable to save upload record"));
  }

  return finalizeResponse.json();
}

export function clientPortalUrl(token: string) {
  if (typeof window === "undefined") return `/client/${token}`;
  return `${window.location.origin}/client/${token}`;
}
