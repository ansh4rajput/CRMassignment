export const MAX_SUPPORT_FILE_SIZE = 25 * 1024 * 1024;

export interface PendingSupportAttachment {
  id: string;
  file_name: string;
  file_size: number;
  mime_type: string | null;
}

async function responseError(response: Response, fallback: string) {
  return (await response.text().catch(() => "")) || fallback;
}

export async function uploadPartnerSupportFile(input: {
  file: File;
  token?: string;
  partnerId?: string;
}): Promise<PendingSupportAttachment> {
  if (!input.file.size) throw new Error(`${input.file.name} is empty`);
  if (input.file.size > MAX_SUPPORT_FILE_SIZE) {
    throw new Error(`${input.file.name} exceeds the 25 MB support attachment limit`);
  }
  const identity = input.token ? { token: input.token } : { partnerId: input.partnerId };
  const common = {
    fileName: input.file.name,
    fileSize: input.file.size,
    mimeType: input.file.type || null,
    ...identity,
  };
  const preparedResponse = await fetch("/api/partner-support-upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "prepare", ...common }),
  });
  if (!preparedResponse.ok)
    throw new Error(await responseError(preparedResponse, "Upload could not be prepared"));
  const prepared = (await preparedResponse.json()) as { signedUrl: string; storagePath: string };

  const uploadBody = new FormData();
  uploadBody.append("cacheControl", "3600");
  uploadBody.append("", input.file, input.file.name);
  const uploadResponse = await fetch(prepared.signedUrl, {
    method: "PUT",
    headers: { "x-upsert": "false" },
    body: uploadBody,
  });
  if (!uploadResponse.ok)
    throw new Error(await responseError(uploadResponse, "File upload failed"));

  const finalizedResponse = await fetch("/api/partner-support-upload", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "finalize", storagePath: prepared.storagePath, ...common }),
  });
  if (!finalizedResponse.ok)
    throw new Error(await responseError(finalizedResponse, "Upload could not be finalized"));
  return finalizedResponse.json() as Promise<PendingSupportAttachment>;
}
