export async function uploadStaffFile(assignmentId: string, file: File, visibility: "shared" | "internal" = "shared") {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("assignmentId", assignmentId);
  formData.append("visibility", visibility);
  const res = await fetch("/api/upload", { method: "POST", body: formData });
  if (!res.ok) throw new Error(await res.text().catch(() => "Upload failed"));
  return res.json();
}

export function clientPortalUrl(token: string) {
  if (typeof window === "undefined") return `/client/${token}`;
  return `${window.location.origin}/client/${token}`;
}
