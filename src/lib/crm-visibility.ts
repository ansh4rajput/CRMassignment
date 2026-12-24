// Central active-record filter for the existing service-role client.
// Keep this list synchronized with crm_visibility_tables() in the migration.
export const CRM_VISIBILITY_TABLES = new Set([
  "assignment_monthly_progress",
  "assignment_writer_messages",
  "assignments",
  "chat_typing",
  "client_contacts",
  "clients",
  "commission_partner_assignment_settings",
  "commission_partner_clients",
  "files",
  "message_files",
  "messages",
  "partner_support_attachments",
  "partner_support_messages",
  "payment_intents",
  "payment_schedule_items",
  "payments",
  "push_notifications",
  "push_subscriptions",
  "secure_chat_deliveries",
  "timeline_events",
  "writer_assignment_history",
  "writer_file_access",
  "writer_handoffs",
  "writer_message_files",
]);

// Existing relational projections are one-level embeds. Filter their archived
// children too (e.g. client assignment counts and chat attachment metadata).
export function crmEmbeddedFilters(projection: unknown): string[] {
  if (typeof projection !== "string") return [];
  const matches = projection.matchAll(
    /(?:^|[,\s])(?:(\w+):)?(\w+)(?:!\w+)*\s*\(/g,
  );
  return [
    ...new Set(
      [...matches]
        .filter((m) => CRM_VISIBILITY_TABLES.has(m[2]))
        .map((m) => `${m[1] || m[2]}.crm_hidden`),
    ),
  ];
}

export function activeQuery<T extends object>(table: string, builder: T): T {
  return new Proxy(builder, {
    get(target, prop, receiver) {
      const original = Reflect.get(target, prop, receiver);
      if (typeof original !== "function") return original;
      if (prop !== "select" && prop !== "update" && prop !== "delete")
        return original.bind(target);
      return (...args: unknown[]) => {
        let query = original.apply(target, args);
        if (CRM_VISIBILITY_TABLES.has(table))
          query = query.eq("crm_hidden", false);
        if (prop === "select")
          for (const path of crmEmbeddedFilters(args[0]))
            query = query.eq(path, false);
        return query;
      };
    },
  });
}
