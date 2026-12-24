import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
const kind = z.enum(["client", "assignment", "file"]);
const item = z.object({ kind, id: z.string().uuid() });
const page = z.number().int().min(1).max(100000).default(1);
export const getCrmActivity = createServerFn({ method: "GET" })
  .validator(
    z.object({
      page,
      search: z.string().max(150).default(""),
      actor: z.string().max(150).default(""),
      entity: z
        .enum(["all", "assignment", "client", "file", "secure_delivery"])
        .default("all"),
      action: z
        .enum([
          "all",
          "created",
          "updated",
          "deleted",
          "recycled",
          "restored",
          "purged",
        ])
        .default("all"),
      from: z.string().datetime().optional(),
      to: z.string().datetime().optional(),
    }),
  )
  .handler(async ({ data }) =>
    (await import("./crm-admin.server")).findActivity(data),
  );
export const getCrmRecycle = createServerFn({ method: "GET" })
  .validator(
    z.object({
      page,
      kind: z.enum(["all", "client", "assignment", "file"]).default("all"),
      search: z.string().max(150).default(""),
    }),
  )
  .handler(async ({ data }) =>
    (await import("./crm-admin.server")).findRecycle(data),
  );
export const restoreCrmRecycle = createServerFn({ method: "POST" })
  .validator(item)
  .handler(async ({ data }) => {
    await (
      await import("./crm-admin.server")
    ).restoreCrmItem(data.kind, data.id);
    return { ok: true };
  });
export const purgeCrmRecycle = createServerFn({ method: "POST" })
  .validator(item)
  .handler(async ({ data }) => {
    await (await import("./crm-admin.server")).purgeCrmItem(data.kind, data.id);
    return { ok: true };
  });
export const linkDocumentVersion = createServerFn({ method: "POST" })
  .validator(
    z.object({
      assignmentId: z.string().uuid(),
      baseId: z.string().uuid(),
      fileId: z.string().uuid(),
      label: z.enum(["draft", "revision", "final"]),
    }),
  )
  .handler(async ({ data }) => {
    await (await import("./crm-admin.server")).linkCrmVersion(data);
    return { ok: true };
  });
export const makeDocumentVersionCurrent = createServerFn({ method: "POST" })
  .validator(
    z.object({
      assignmentId: z.string().uuid(),
      fileId: z.string().uuid(),
    }),
  )
  .handler(async ({ data }) => {
    await (await import("./crm-admin.server")).makeCrmVersionCurrent(data);
    return { ok: true };
  });
