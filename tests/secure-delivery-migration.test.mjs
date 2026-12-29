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
      new URL("../supabase/migrations/20261221130943_secure_chat_deliveries.sql", import.meta.url),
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
      assert.deepEqual((await db.query("select bucket_id from storage.objects")).rows, [
        { bucket_id: "regular" },
      ]);
      assert.equal(
        (await db.query("select id from storage.buckets where id = 'secure-chat-deliveries'")).rows
          .length,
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
      (await db.query("select id from public.messages where id = $1", [badId])).rows.length,
      0,
    );
    await db.query(call, [id, assignmentId, staffId, false, false]);
    assert.deepEqual(
      (await db.query("select paid, approved, preview_pages from public.secure_chat_deliveries"))
        .rows,
      [{ paid: false, approved: false, preview_pages: [1, 3, 5] }],
    );
    assert.equal(
      (await db.query("select visible_to_writer from public.messages where id = $1", [id])).rows[0]
        .visible_to_writer,
      false,
    );
    await assert.rejects(
      db.query("update public.secure_chat_deliveries set approved = true where message_id = $1", [
        id,
      ]),
      /check constraint/,
    );
    await db.query("update public.secure_chat_deliveries set paid = true where message_id = $1", [
      id,
    ]);
    await db.query(
      "update public.secure_chat_deliveries set approved = true where message_id = $1 and paid = true",
      [id],
    );
    assert.deepEqual(
      (await db.query("select paid, approved from public.secure_chat_deliveries")).rows,
      [{ paid: true, approved: true }],
    );
    await db.query(
      "update public.secure_chat_deliveries set paid = false, approved = false where message_id = $1",
      [id],
    );
    assert.deepEqual(
      (await db.query("select paid, approved from public.secure_chat_deliveries")).rows,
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
        db.query(automaticCall, [autoId, assignmentId, staffId, 20, false, false]),
        /permission denied/,
      );
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    await assert.rejects(
      db.query(automaticCall, [autoBad, assignmentId, staffId, 20, false, true]),
      /check constraint/,
    );
    assert.equal(
      (await db.query("select id from public.messages where id = $1", [autoBad])).rows.length,
      0,
    );
    await db.query(automaticCall, [autoId, assignmentId, staffId, 20, false, false]);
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

test("batch migration preserves legacy deliveries and gates all mixed attachments in one message", async () => {
  const db = new PGlite();
  const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create schema storage;
      create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
      create table storage.objects (bucket_id text);
      create table public.messages (id uuid primary key, assignment_id uuid, sender_type text, sender_name text, body text, visible_to_writer boolean);
      create table public.crm_storage_cleanup (bucket text, path text, unique (bucket, path));
      grant select, insert, delete on public.messages, public.crm_storage_cleanup to service_role;
    `);
    for (const migration of [
      "20261221130943_secure_chat_deliveries.sql",
      "20261221133458_automatic_secure_delivery_preview.sql",
    ]) {
      await db.exec(
        await readFile(new URL(`../supabase/migrations/${migration}`, import.meta.url), "utf8"),
      );
    }
    await db.query(
      "select public.create_automatic_secure_chat_delivery($1,$2,$3,'Staff','Legacy','old.pdf',6,true,true)",
      [id(1), id(2), id(3)],
    );
    await db.exec(
      await readFile(
        new URL(
          "../supabase/migrations/20261224120000_secure_delivery_multiple_files.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );

    const bucket = (await db.query("select public, allowed_mime_types from storage.buckets"))
      .rows[0];
    assert.equal(bucket.public, false);
    assert.equal(bucket.allowed_mime_types.length, 6);
    const call =
      "select public.create_secure_chat_delivery_batch($1,$2,$3,'Staff','Mixed files',$4::jsonb,$5,$6)";
    const files = [
      { id: id(10), file_name: "assignment.pdf", format: "pdf", page_count: 7 },
      { id: id(11), file_name: "assignment.docx", format: "docx", page_count: null },
      { id: id(12), file_name: "slides.pptx", format: "pptx", page_count: null },
    ];
    const args = (messageId, attachments, paid = false, approved = false) => [
      messageId,
      id(2),
      id(3),
      JSON.stringify(attachments),
      paid,
      approved,
    ];
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      await assert.rejects(db.query(call, args(id(4), files)), /permission denied/);
      await assert.rejects(
        db.query("select * from public.secure_chat_delivery_files"),
        /permission denied/,
      );
      await db.exec("reset role");
    }

    await db.exec("set role service_role");
    await assert.rejects(db.query(call, args(id(4), files, false, true)), /check constraint/);
    await assert.rejects(db.query(call, args(id(4), [])), /1 to 10 files/);
    await assert.rejects(
      db.query(call, args(id(4), [{ ...files[1], page_count: 5 }])),
      /check constraint/,
    );
    await assert.rejects(
      db.query(
        call,
        args(id(4), [
          { ...files[0], page_count: 198 },
          { ...files[0], id: id(13) },
        ]),
      ),
      /200 pages combined/,
    );
    assert.deepEqual((await db.query("select id from public.messages")).rows, [{ id: id(1) }]);

    await db.query(call, args(id(4), files));
    assert.deepEqual(
      (await db.query("select visible_to_writer from public.messages where id=$1", [id(4)])).rows,
      [{ visible_to_writer: false }],
    );
    assert.deepEqual(
      (
        await db.query(
          "select id, file_name, format, page_count from public.secure_chat_delivery_files order by position",
        )
      ).rows,
      files,
    );
    assert.deepEqual(
      (
        await db.query(
          "select file_name, paid, approved from public.secure_chat_deliveries order by message_id",
        )
      ).rows,
      [
        { file_name: "old.pdf", paid: true, approved: true },
        { file_name: null, paid: false, approved: false },
      ],
    );
    await assert.rejects(
      db.query("update public.secure_chat_deliveries set approved = true where message_id=$1", [
        id(4),
      ]),
      /check constraint/,
    );
    await db.query(
      "update public.secure_chat_deliveries set paid = true, approved = true where message_id=$1",
      [id(4)],
    );
    await db.query("delete from public.messages where id=$1", [id(4)]);
    assert.deepEqual(
      (await db.query("select path from public.crm_storage_cleanup order by path")).rows.map(
        ({ path }) => path,
      ),
      [
        `deliveries/${id(4)}/${id(10)}/original.pdf`,
        `deliveries/${id(4)}/${id(10)}/preview-1.jpg`,
        `deliveries/${id(4)}/${id(10)}/preview-2.jpg`,
        `deliveries/${id(4)}/${id(11)}/original.docx`,
        `deliveries/${id(4)}/${id(12)}/original.pptx`,
      ],
    );
  } finally {
    await db.close();
  }
});
