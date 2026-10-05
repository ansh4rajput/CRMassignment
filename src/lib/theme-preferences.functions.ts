import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const roleSchema = z.enum(["staff", "client", "writer", "partner"]);
const modeSchema = z.enum(["normal", "dark", "soft-purple", "deep-purple", "custom"]);
const hexColorSchema = z.string().regex(/^#[0-9a-f]{6}$/i);
const customThemeSchema = z.object({
  background: hexColorSchema,
  card: hexColorSchema,
  foreground: hexColorSchema,
  primary: hexColorSchema,
  sidebar: hexColorSchema,
});
const identitySchema = z.object({
  role: roleSchema,
  token: z.string().min(1).max(1024).optional(),
});

async function requireThemeIdentity(role: z.infer<typeof roleSchema>, token?: string) {
  if (role === "staff") {
    const { requireStaffUser } = await import("@/lib/auth-middleware.server");
    const user = await requireStaffUser();
    return { recipientType: role, recipientId: user.id };
  }

  if (!token) throw new Error("Portal token is required");

  if (role === "client") {
    const { requireClient } = await import("@/lib/portal.functions");
    const { client } = await requireClient(token);
    return { recipientType: role, recipientId: client.id };
  }

  if (role === "writer") {
    const { requireWriterPortalAccess } = await import("@/lib/writerFun/writer-portal.functions");
    const writer = await requireWriterPortalAccess(token);
    return { recipientType: role, recipientId: writer.id };
  }

  const { requirePartnerAccess } =
    await import("@/features/partner-support/partner-support.functions");
  const partner = await requirePartnerAccess(token);
  return { recipientType: role, recipientId: partner.id };
}

export const getThemePreference = createServerFn({ method: "GET" })
  .validator(identitySchema)
  .handler(async ({ data }) => {
    const identity = await requireThemeIdentity(data.role, data.token);
    const { supabase } = await import("@/lib/supabase.server");
    const { data: preference, error } = await supabase
      .from("theme_preferences")
      .select("theme_mode, custom_theme")
      .eq("recipient_type", identity.recipientType)
      .eq("recipient_id", identity.recipientId)
      .maybeSingle();

    if (error) throw error;
    if (!preference) return null;

    const mode = modeSchema.safeParse(preference.theme_mode);
    const custom = customThemeSchema.safeParse(preference.custom_theme);
    if (!mode.success || !custom.success) return null;
    return { mode: mode.data, custom: custom.data };
  });

export const saveThemePreference = createServerFn({ method: "POST" })
  .validator(
    identitySchema.extend({
      mode: modeSchema,
      custom: customThemeSchema,
    }),
  )
  .handler(async ({ data }) => {
    const identity = await requireThemeIdentity(data.role, data.token);
    const { supabase } = await import("@/lib/supabase.server");
    const { error } = await supabase.from("theme_preferences").upsert(
      {
        recipient_type: identity.recipientType,
        recipient_id: identity.recipientId,
        theme_mode: data.mode,
        custom_theme: data.custom,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "recipient_type,recipient_id" },
    );
    if (error) throw error;
    return { ok: true };
  });
