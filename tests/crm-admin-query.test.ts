import test from "node:test";
import assert from "node:assert/strict";
import {
  activeQuery,
  crmEmbeddedFilters,
  CRM_VISIBILITY_TABLES,
} from "../src/lib/crm-visibility.ts";
import {
  withCrmRequest,
  identifyCrmStaff,
  crmStaffId,
} from "../src/lib/crm-request.server.ts";
test("normal queries hide archive roots and nested relations", () => {
  const calls: unknown[][] = [];
  const filter = {
    eq(...args: unknown[]) {
      calls.push(args);
      return this;
    },
  };
  const builder = {
    select(...args: unknown[]) {
      calls.push(args);
      return filter;
    },
    update() {
      return filter;
    },
    delete() {
      return filter;
    },
    insert() {
      return filter;
    },
  };
  const q = activeQuery("clients", builder);
  q.select("*, assignments(id, title, status)");
  assert.deepEqual(calls, [
    ["*, assignments(id, title, status)"],
    ["crm_hidden", false],
    ["assignments.crm_hidden", false],
  ]);
  calls.length = 0;
  q.update();
  q.delete();
  assert.deepEqual(calls, [
    ["crm_hidden", false],
    ["crm_hidden", false],
  ]);
  assert.deepEqual(
    crmEmbeddedFilters("message_id, files!inner(id,file_name,visibility)"),
    ["files.crm_hidden"],
  );
  assert.deepEqual(crmEmbeddedFilters("client:clients(id,name), writers(id)"), [
    "client.crm_hidden",
  ]);
  assert.ok(CRM_VISIBILITY_TABLES.has("secure_chat_deliveries"));
});
test("independent authenticated requests cannot exchange activity actors", async () => {
  assert.equal(crmStaffId(), undefined);
  const sleep = (n: number) => new Promise((r) => setTimeout(r, n));
  const result = await Promise.all([
    withCrmRequest(async () => {
      await sleep(5);
      identifyCrmStaff("admin-one");
      await sleep(12);
      return crmStaffId();
    }),
    withCrmRequest(async () => {
      identifyCrmStaff("admin-two");
      await sleep(9);
      return crmStaffId();
    }),
    withCrmRequest(async () => {
      await sleep(7);
      return crmStaffId();
    }),
  ]);
  assert.deepEqual(result, ["admin-one", "admin-two", undefined]);
  assert.equal(crmStaffId(), undefined);
});

test("Supabase client sends archive filters and verified actor header", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  const { crmDatabaseFetch } = await import("../src/lib/crm-request.server.ts");
  const original = globalThis.fetch;
  const requests: { url: string; headers: Headers }[] = [];
  globalThis.fetch = async (input, init) => {
    requests.push({ url: String(input), headers: new Headers(init?.headers) });
    return new Response("[]", {
      headers: { "content-type": "application/json" },
    });
  };
  try {
    const db = createClient("https://crm-test.invalid", "test-service-key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: crmDatabaseFetch },
    });
    await withCrmRequest(async () => {
      identifyCrmStaff("validated-admin");
      await activeQuery("clients", db.from("clients")).select(
        "*, assignments(id)",
      );
    });
    await withCrmRequest(async () => {
      await activeQuery("files", db.from("files")).select("id");
    });
    const url = new URL(requests[0].url);
    assert.equal(url.searchParams.get("crm_hidden"), "eq.false");
    assert.equal(url.searchParams.get("assignments.crm_hidden"), "eq.false");
    assert.equal(requests[0].headers.get("x-crm-staff-id"), "validated-admin");
    assert.equal(requests[1].headers.get("x-crm-staff-id"), null);
  } finally {
    globalThis.fetch = original;
  }
});
