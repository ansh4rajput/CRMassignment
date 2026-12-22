import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

// Executes the actual migration on an isolated PostgreSQL engine. The minimal
// pre-existing tables are representative fixtures, not production data.
test("migration creates private storage, denies direct client access and enforces approval atomically", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema storage;
      grant usage on schema storage to anon, authenticated, service_role;
      create table storage.buckets (
        id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
      );
      create table storage.objects (id uuid primary key, bucket_id text not null);
      alter table storage.objects enable row level security;
      alter table storage.buckets enable row level security;
      grant select, insert, update, delete on storage.objects, storage.buckets to anon, authenticated, service_role;
      -- Simulate broad older permissive Storage policies. New restrictive
      -- policies must still keep the secure bucket private.
      create policy old_objects_policy on storage.objects for all using (true) with check (true);
      create policy old_buckets_policy on storage.buckets for all using (true) with check (true);
      create table public.messages (
        id uuid primary key, assignment_id uuid, sender_type text, sender_name text,
        body text, visible_to_writer boolean
      );
      grant select, insert, update, delete on public.messages to service_role;
    `);
    const migration = await readFile(
      new URL(
        "../supabase/migrations/20261221130943_secure_chat_deliveries.sql",
        import.meta.url,
      ),
      "utf8",
    );
    await db.exec(migration);
    const metadata = await db.query(
      "select public, file_size_limit from storage.buckets where id = 'secure-chat-deliveries'",
    );
    assert.equal(metadata.rows[0].public, false);
    await db.exec(`
      insert into storage.buckets (id, name, public) values ('regular', 'regular', true);
      insert into storage.objects (id, bucket_id) values
        ('00000000-0000-4000-8000-000000000010', 'secure-chat-deliveries'),
        ('00000000-0000-4000-8000-000000000011', 'regular');
    `);
    const id = "00000000-0000-4000-8000-000000000001";
    const badId = "00000000-0000-4000-8000-000000000002";
    const assignmentId = "00000000-0000-4000-8000-000000000003";
    const staffId = "00000000-0000-4000-8000-000000000004";
    const call =
      "select public.create_secure_chat_delivery($1,$2,$3,'Staff','New delivery','test.pdf',6,array[1,3,5],$4,$5)";
    for (const role of ["anon", "authenticated"]) {
      await db.exec("set role " + role);
      assert.deepEqual(
        (await db.query("select bucket_id from storage.objects")).rows,
        [{ bucket_id: "regular" }],
      );
      assert.equal(
        (
          await db.query(
            "select id from storage.buckets where id = 'secure-chat-deliveries'",
          )
        ).rows.length,
        0,
      );
      await assert.rejects(
        db.query("select * from public.secure_chat_deliveries"),
        /permission denied/,
      );
      await assert.rejects(
        db.query(call, [id, assignmentId, staffId, true, true]),
        /permission denied/,
      );
      await assert.rejects(
        db.query(
          "insert into storage.objects values ('00000000-0000-4000-8000-000000000020','secure-chat-deliveries')",
        ),
        /row-level security/,
      );
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    await assert.rejects(
      db.query(call, [badId, assignmentId, staffId, false, true]),
      /check constraint/,
    );
    assert.equal(
      (await db.query("select id from public.messages where id = $1", [badId]))
        .rows.length,
      0,
    );
    await db.query(call, [id, assignmentId, staffId, false, false]);
    assert.deepEqual(
      (
        await db.query(
          "select paid, approved, preview_pages from public.secure_chat_deliveries",
        )
      ).rows,
      [{ paid: false, approved: false, preview_pages: [1, 3, 5] }],
    );
    assert.equal(
      (
        await db.query(
          "select visible_to_writer from public.messages where id = $1",
          [id],
        )
      ).rows[0].visible_to_writer,
      false,
    );
    await assert.rejects(
      db.query(
        "update public.secure_chat_deliveries set approved = true where message_id = $1",
        [id],
      ),
      /check constraint/,
    );
    await db.query(
      "update public.secure_chat_deliveries set paid = true where message_id = $1",
      [id],
    );
    await db.query(
      "update public.secure_chat_deliveries set approved = true where message_id = $1 and paid = true",
      [id],
    );
    assert.deepEqual(
      (
        await db.query(
          "select paid, approved from public.secure_chat_deliveries",
        )
      ).rows,
      [{ paid: true, approved: true }],
    );
    await db.query(
      "update public.secure_chat_deliveries set paid = false, approved = false where message_id = $1",
      [id],
    );
    assert.deepEqual(
      (
        await db.query(
          "select paid, approved from public.secure_chat_deliveries",
        )
      ).rows,
      [{ paid: false, approved: false }],
    );
    // Simulate upgrading a previously deployed CRM with an existing manual delivery.
    await db.exec("reset role");
    await db.exec(
      await readFile(
        new URL(
          "../supabase/migrations/20261221133458_automatic_secure_delivery_preview.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    assert.deepEqual(
      (
        await db.query(
          "select preview_mode, preview_pages from public.secure_chat_deliveries where message_id = $1",
          [id],
        )
      ).rows,
      [{ preview_mode: "manual", preview_pages: [1, 3, 5] }],
    );

    const autoId = "00000000-0000-4000-8000-000000000030";
    const autoBad = "00000000-0000-4000-8000-000000000031";
    const automaticCall =
      "select public.create_automatic_secure_chat_delivery($1,$2,$3,'Staff','Auto delivery','test.pdf',$4,$5,$6)";
    for (const role of ["anon", "authenticated"]) {
      await db.exec("set role " + role);
      await assert.rejects(
        db.query(automaticCall, [
          autoId,
          assignmentId,
          staffId,
          20,
          false,
          false,
        ]),
        /permission denied/,
      );
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    await assert.rejects(
      db.query(automaticCall, [
        autoBad,
        assignmentId,
        staffId,
        20,
        false,
        true,
      ]),
      /check constraint/,
    );
    assert.equal(
      (
        await db.query("select id from public.messages where id = $1", [
          autoBad,
        ])
      ).rows.length,
      0,
    );
    await db.query(automaticCall, [
      autoId,
      assignmentId,
      staffId,
      20,
      false,
      false,
    ]);
    assert.deepEqual(
      (
        await db.query(
          "select preview_mode, preview_pages, paid, approved from public.secure_chat_deliveries where message_id = $1",
          [autoId],
        )
      ).rows,
      [
        {
          preview_mode: "automatic_30",
          preview_pages: [1, 2, 3, 4, 5, 6],
          paid: false,
          approved: false,
        },
      ],
    );
    await assert.rejects(
      db.query(
        "update public.secure_chat_deliveries set preview_pages = array[1,2,3,4,5,6,7] where message_id = $1",
        [autoId],
      ),
      /check constraint/,
    );
    await assert.rejects(
      db.query(
        "update public.secure_chat_deliveries set preview_pages = array[2,3,4,5,6,7] where message_id = $1",
        [autoId],
      ),
      /check constraint/,
    );
    const plans = await db.query(
      "select n, public.secure_delivery_30_percent_pages(n) as pages from generate_series(1,200) as nums(n)",
    );
    for (const { n, pages } of plans.rows)
      assert.deepEqual(
        pages,
        Array.from({ length: Math.ceil(n * 0.3) }, (_, i) => i + 1),
      );
  } finally {
    await db.close();
  }
});
