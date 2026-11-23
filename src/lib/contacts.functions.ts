import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { DISCOUNT_PERCENT, MAX_CONTACTS_PER_CLIENT, REQUIRED_VERIFIED_CONTACTS, normalizePhone } from "@/lib/discount";

export interface ClientContactView {
  id: string;
  name: string;
  university: string;
  phone: string;
  email: string | null;
  status: "pending" | "verified" | "rejected";
}

export interface ContactsOverview {
  contacts: ClientContactView[];
  verifiedCount: number;
  required: number;
  percent: number;
  redeemed: boolean;
  /** Hidden for clients until online payments are configured, since the discount is redeemed at checkout. */
  enabled: boolean;
}

export interface StaffContactRow extends ClientContactView {
  profile_checked: boolean;
  whatsapp_active: boolean;
  verification_note: string | null;
  verified_at: string | null;
  created_at: string;
}

const text = (min: number, max: number) => z.string().trim().min(min).max(max);

async function overview(token: string): Promise<ContactsOverview> {
  const { requireClient } = await import("@/lib/portal.functions");
  const { onlinePaymentsEnabled } = await import("@/lib/cashfree.server");
  const { supabase, client } = await requireClient(token);
  const { data } = await supabase
    .from("client_contacts")
    .select("id, name, university, phone, email, status")
    .eq("client_id", client.id)
    .order("created_at", { ascending: true });
  const contacts = (data ?? []) as ClientContactView[];
  return {
    contacts,
    verifiedCount: contacts.filter((c) => c.status === "verified").length,
    required: REQUIRED_VERIFIED_CONTACTS,
    percent: DISCOUNT_PERCENT,
    redeemed: Boolean((client as { discount_redeemed_at?: string | null }).discount_redeemed_at),
    enabled: onlinePaymentsEnabled(),
  };
}

export const getClientContacts = createServerFn({ method: "GET" })
  .validator(z.object({ token: z.string().min(6) }))
  .handler(({ data }) => overview(data.token));

export const addClientContact = createServerFn({ method: "POST" })
  .validator(
    z.object({
      token: z.string().min(6),
      name: text(2, 100),
      university: text(2, 150),
      phone: text(7, 25),
      email: z.string().trim().email().max(200).optional().or(z.literal("")),
    }),
  )
  .handler(async ({ data }) => {
    const { requireClient } = await import("@/lib/portal.functions");
    const { supabase, client } = await requireClient(data.token);

    const phone = normalizePhone(data.phone);
    if (phone.length < 7 || phone.length > 15) throw new Error("Enter a valid phone number");
    const ownPhone = normalizePhone(client.phone ?? "");
    if (ownPhone && phone.slice(-10) === ownPhone.slice(-10)) throw new Error("You can't add your own number");
    const email = data.email ? data.email.toLowerCase() : null;
    if (email && client.email && email === client.email.toLowerCase()) throw new Error("You can't add your own email");

    const { data: existing } = await supabase.from("client_contacts").select("id").eq("client_id", client.id);
    if ((existing ?? []).length >= MAX_CONTACTS_PER_CLIENT) {
      throw new Error(`You can add up to ${MAX_CONTACTS_PER_CLIENT} contacts`);
    }

    const { error } = await supabase.from("client_contacts").insert({
      client_id: client.id,
      name: data.name,
      university: data.university,
      phone: data.phone,
      phone_normalized: phone,
      email,
    });
    if (error?.code === "23505") throw new Error("You've already added this phone number");
    if (error) throw new Error("Could not add the contact");
    return overview(data.token);
  });

export const removeClientContact = createServerFn({ method: "POST" })
  .validator(z.object({ token: z.string().min(6), contactId: z.string() }))
  .handler(async ({ data }) => {
    const { requireClient } = await import("@/lib/portal.functions");
    const { supabase, client } = await requireClient(data.token);
    // Verified contacts are locked in so a client can't swap them out after the check.
    await supabase
      .from("client_contacts")
      .delete()
      .eq("id", data.contactId)
      .eq("client_id", client.id)
      .neq("status", "verified");
    return overview(data.token);
  });

// ---- Staff ----

export const listClientContacts = createServerFn({ method: "GET" })
  .validator(z.object({ clientId: z.string() }))
  .handler(async ({ data }): Promise<StaffContactRow[]> => {
    const [{ requireStaffUser }, { supabase }] = await Promise.all([
      import("@/lib/auth-middleware.server"),
      import("@/lib/supabase.server"),
    ]);
    await requireStaffUser();
    const { data: rows } = await supabase
      .from("client_contacts")
      .select("id, name, university, phone, email, status, profile_checked, whatsapp_active, verification_note, verified_at, created_at")
      .eq("client_id", data.clientId)
      .order("created_at", { ascending: true });
    return (rows ?? []) as StaffContactRow[];
  });

export const reviewClientContact = createServerFn({ method: "POST" })
  .validator(
    z.object({
      contactId: z.string(),
      decision: z.enum(["verify", "reject", "reset"]),
      profileChecked: z.boolean().optional(),
      whatsappActive: z.boolean().optional(),
      note: z.string().trim().max(500).optional(),
    }),
  )
  .handler(async ({ data }) => {
    const [{ requireStaffUser }, { supabase }] = await Promise.all([
      import("@/lib/auth-middleware.server"),
      import("@/lib/supabase.server"),
    ]);
    const staff = await requireStaffUser();

    const { data: contact } = await supabase.from("client_contacts").select("id, client_id, status").eq("id", data.contactId).maybeSingle();
    if (!contact) throw new Error("Contact not found");
    const { data: before } = await supabase
      .from("client_contacts")
      .select("id")
      .eq("client_id", contact.client_id)
      .eq("status", "verified");
    const verifiedBefore = (before ?? []).length;

    if (data.decision === "verify" && !(data.profileChecked && data.whatsappActive)) {
      throw new Error("Confirm both the profile check and the WhatsApp check first");
    }
    const patch =
      data.decision === "verify"
        ? {
            status: "verified",
            profile_checked: true,
            whatsapp_active: true,
            verified_by_staff_id: staff.id,
            verified_at: new Date().toISOString(),
          }
        : data.decision === "reject"
          ? { status: "rejected", profile_checked: Boolean(data.profileChecked), whatsapp_active: Boolean(data.whatsappActive), verified_by_staff_id: staff.id, verified_at: null }
          : { status: "pending", profile_checked: false, whatsapp_active: false, verified_by_staff_id: null, verified_at: null };

    const { error } = await supabase
      .from("client_contacts")
      .update({ ...patch, verification_note: data.note || null, updated_at: new Date().toISOString() })
      .eq("id", contact.id);
    if (error?.code === "23505") throw new Error("This phone number is already a verified contact for another client");
    if (error) throw new Error("Could not save the review");

    let unlocked = false;
    if (data.decision === "verify" && verifiedBefore + 1 === REQUIRED_VERIFIED_CONTACTS) {
      const [{ data: client }, { notifyDiscountUnlocked }] = await Promise.all([
        supabase.from("clients").select("id, name, email, client_token").eq("id", contact.client_id).maybeSingle(),
        import("@/lib/email-notifications.server"),
      ]);
      if (client) {
        unlocked = true;
        await notifyDiscountUnlocked({
          clientId: client.id,
          name: client.name,
          email: client.email,
          clientToken: client.client_token,
          percent: DISCOUNT_PERCENT,
        });
      }
    }
    return { ok: true, unlocked };
  });
