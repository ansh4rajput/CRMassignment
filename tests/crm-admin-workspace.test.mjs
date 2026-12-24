import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const [
  staff,
  client,
  assignment,
  file,
  other,
  newFile,
  message,
  writerMessage,
  secure,
  otherClient,
  otherAssignment,
] = Array.from({ length: 11 }, (_, i) => id(i + 1));

test("admin workspace migration: archive, hide related data, restore, versions, activity, purge and permissions", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
   create role anon; create role authenticated; create role service_role bypassrls;
   create table public.staff_users(id uuid primary key,name text,email text);
   create table public.clients(id uuid primary key,name text,status text,client_token text);
   create table public.assignments(id uuid primary key,client_id uuid references clients on delete cascade,title text,status text,deadline timestamptz,assigned_writer_id uuid,internal_notes text,progress int,price numeric,currency text);
   create table public.files(id uuid primary key,assignment_id uuid references assignments on delete cascade,file_name text,storage_path text,visibility text,uploader_type text,submission_type text,verified_word_count int);
   create table public.messages(id uuid primary key,assignment_id uuid references assignments on delete cascade,client_id uuid references clients on delete cascade,file_id uuid references files on delete set null,body text);
   create table public.assignment_writer_messages(id uuid primary key,assignment_id uuid references assignments on delete cascade);
   create table public.message_files(message_id uuid references messages on delete cascade,file_id uuid references files on delete cascade);
   create table public.writer_message_files(message_id uuid references assignment_writer_messages on delete cascade,file_id uuid references files on delete cascade);
   create table public.secure_chat_deliveries(message_id uuid primary key references messages on delete cascade,file_name text,preview_pages int[],paid boolean,approved boolean);
   create table public.payments(id uuid primary key,assignment_id uuid references assignments on delete cascade,amount numeric);
   create table public.payment_intents(id uuid primary key,assignment_id uuid references assignments on delete cascade,status text);
   create table public.client_contacts(id uuid primary key,client_id uuid references clients on delete cascade);
   create table public.timeline_events(id uuid primary key,assignment_id uuid references assignments on delete cascade);
   create table public.push_subscriptions(id uuid primary key,recipient_type text,recipient_id uuid);
   grant usage on schema public to anon,authenticated,service_role;
   grant select,insert,update,delete on all tables in schema public to service_role;
   grant select on clients,assignments,files,messages to anon,authenticated;
   alter table clients enable row level security;create policy old_clients on clients for select using(true);
   alter table assignments enable row level security;create policy old_assignments on assignments for select using(true);
   alter table files enable row level security;create policy old_files on files for select using(true);
   alter table messages enable row level security;create policy old_messages on messages for select using(true);
   insert into staff_users values ('${staff}','Test Admin','hidden@example.invalid');
   insert into clients values ('${client}','Client A','active','private-token'),('${otherClient}','Client B','active','other-token');
   insert into assignments values ('${assignment}','${client}','Assignment A','pending',now(),null,'secret',10,50,'USD'),('${otherAssignment}','${otherClient}','Assignment B','pending',now(),null,null,10,50,'USD');
   insert into files values ('${file}','${assignment}','Draft.pdf','a/staff/draft.pdf','internal','staff','draft',null),('${other}','${assignment}','Other.pdf','a/staff/other.pdf','shared','staff','final',null);
   insert into messages values ('${message}','${assignment}',null,'${file}','attachment'),('${secure}','${assignment}',null,null,'secure');
   insert into assignment_writer_messages values ('${writerMessage}','${assignment}');
   insert into message_files values ('${message}','${file}');
   insert into writer_message_files values ('${writerMessage}','${file}');
   insert into secure_chat_deliveries values ('${secure}','Protected.pdf',array[1,2],false,false);
   insert into payments values ('${id(15)}','${assignment}',10);
   insert into client_contacts values ('${id(16)}','${client}');
   insert into push_subscriptions values ('${id(17)}','client','${client}');
  `);
    await db.exec(
      await readFile(
        new URL(
          "../supabase/migrations/20261223140000_crm_admin_workspace.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    await db.exec("set role service_role");
    await db.query("select set_config('request.headers',$1,false)", [
      JSON.stringify({ "x-crm-staff-id": staff }),
    ]);
    await db.query(
      "update assignments set status='in_progress',internal_notes='new confidential note' where id=$1",
      [assignment],
    );
    const logs = (
      await db.query(
        "select actor_name,after_values from crm_activity_log where action='updated'",
      )
    ).rows;
    assert.equal(logs[0].actor_name, "Test Admin");
    assert.equal(logs[0].after_values.status, "in_progress");
    assert.equal(logs[0].after_values.internal_notes, "changed");
    assert.ok(!JSON.stringify(logs).includes("new confidential note"));
    const hidden = async (table) =>
      Number(
        (
          await db.query(
            "select count(*)::int n from " + table + " where crm_hidden",
          )
        ).rows[0].n,
      );
    const call = async (fn, kind, id) =>
      db.query("select " + fn + "($1,$2)", [kind, id]);

    // Archive one file without deleting its bytes or the chat message itself.
    await call("crm_archive", "file", file);
    assert.equal(await hidden("files"), 1);
    assert.equal(await hidden("messages"), 0);
    assert.equal(await hidden("message_files"), 1);
    assert.equal(await hidden("writer_message_files"), 1);
    await call("crm_archive", "client", client);
    for (const [table, count] of Object.entries({
      clients: 1,
      assignments: 1,
      files: 2,
      messages: 2,
      assignment_writer_messages: 1,
      payments: 1,
      secure_chat_deliveries: 1,
      client_contacts: 1,
      push_subscriptions: 1,
    }))
      assert.equal(await hidden(table), count, table);
    // Old public policy does not expose archived data.
    await db.exec("reset role; set role anon");
    assert.equal((await db.query("select id from assignments")).rows.length, 1);
    await assert.rejects(
      db.query("select * from crm_activity_log"),
      /permission denied/,
    );
    await assert.rejects(
      call("crm_restore", "client", client),
      /permission denied/,
    );
    await db.exec("reset role; set role service_role");
    await assert.rejects(call("crm_restore", "file", file), /parent/);
    await assert.rejects(
      db.query(
        "insert into files(id,assignment_id,file_name,storage_path,visibility,uploader_type) values($1,$2,'Late.pdf','late','internal','staff')",
        [newFile, assignment],
      ),
      /recycle bin/,
    );
    await call("crm_restore", "client", client);
    assert.equal(await hidden("assignments"), 0);
    assert.equal(await hidden("files"), 1);
    assert.equal(await hidden("message_files"), 1);
    await call("crm_restore", "file", file);
    assert.equal(await hidden("files"), 0);
    assert.equal(await hidden("message_files"), 0);
    assert.equal(
      (await db.query("select count(*)::int n from payments")).rows[0].n,
      1,
    );

    // New internal version is linked without changing old file visibility or path.
    await db.query(
      "insert into files(id,assignment_id,file_name,storage_path,visibility,uploader_type) values($1,$2,'Revised.pdf','new','internal','staff')",
      [newFile, assignment],
    );
    await db.query("select crm_link_version($1,$2,$3,'revision')", [
      assignment,
      file,
      newFile,
    ]);
    const versions = (
      await db.query(
        "select crm_version_number,crm_version_label,crm_version_current,visibility,storage_path from files where crm_version_group=$1 order by crm_version_number",
        [file],
      )
    ).rows;
    assert.deepEqual(versions, [
      {
        crm_version_number: 1,
        crm_version_label: "draft",
        crm_version_current: false,
        visibility: "internal",
        storage_path: "a/staff/draft.pdf",
      },
      {
        crm_version_number: 2,
        crm_version_label: "revision",
        crm_version_current: true,
        visibility: "internal",
        storage_path: "new",
      },
    ]);
    await db.query("select crm_make_current($1,$2)", [assignment, file]);
    assert.equal(
      (
        await db.query("select crm_version_current from files where id=$1", [
          file,
        ])
      ).rows[0].crm_version_current,
      true,
    );
    await assert.rejects(
      db.query("select crm_link_version($1,$2,$3,'final')", [
        otherAssignment,
        file,
        newFile,
      ]),
      /Invalid version files/,
    );
    // Approvals are audited but preview and payment flags are untouched by versioning.
    await db.query(
      "update secure_chat_deliveries set paid=true,approved=true where message_id=$1",
      [secure],
    );
    assert.equal(
      (
        await db.query(
          "select actor_name from crm_activity_log where entity_type='secure_delivery' and action='updated'",
        )
      ).rows[0].actor_name,
      "Test Admin",
    );
    // Guard pending online order; no payment gateway code is changed.
    await db.query("insert into payment_intents values($1,$2,'pending')", [
      id(20),
      assignment,
    ]);
    await assert.rejects(
      call("crm_archive", "assignment", assignment),
      /pending/,
    );
    await db.query("delete from payment_intents where id=$1", [id(20)]);
    await call("crm_archive", "assignment", assignment);
    await assert.rejects(
      db.query("select crm_purge('assignment',$1,false)", [assignment]),
      /Retention/,
    );
    await db.query("select crm_purge('assignment',$1,true)", [assignment]);
    assert.equal(
      (
        await db.query("select count(*)::int n from assignments where id=$1", [
          assignment,
        ])
      ).rows[0].n,
      0,
    );
    assert.equal(
      (
        await db.query("select count(*)::int n from assignments where id=$1", [
          otherAssignment,
        ])
      ).rows[0].n,
      1,
    );
    const paths = (
      await db.query("select path from crm_storage_cleanup order by path")
    ).rows.map((x) => x.path);
    assert.ok(paths.includes("a/staff/draft.pdf"));
    assert.ok(paths.includes("deliveries/" + secure + "/original.pdf"));
    assert.ok(paths.includes("deliveries/" + secure + "/preview-2.jpg"));
    assert.equal(
      (await db.query("select count(*)::int n from crm_recycle_entries"))
        .rows[0].n,
      0,
    );
  } finally {
    await db.close();
  }
});
