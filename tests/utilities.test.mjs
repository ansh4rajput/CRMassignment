import assert from "node:assert/strict";
import test from "node:test";
import { discountOn, normalizePhone } from "../src/lib/discount.ts";
import {
  CHAT_MESSAGE_EDIT_WINDOW_MS,
  CHAT_MESSAGE_DELETE_RETENTION_MS,
  chatMessageDeleteExpiresAt,
  isWithinChatMessageEditWindow,
  isWithinChatMessageRestoreWindow,
} from "../src/lib/chat-limits.ts";
import { formatBytes, toDateTimeLocalValue, CURRENCIES } from "../src/lib/format.ts";
import { previewType } from "../src/lib/preview-type.ts";

test("discount: ten percent of a positive balance", () => {
  assert.equal(discountOn(250), 25);
});
test("discount: rounds to currency precision", () => {
  assert.equal(discountOn(19.99), 2);
});
test("discount: no discount on a zero balance", () => {
  assert.equal(discountOn(0), 0);
});
test("phone normalization removes non-digit formatting", () => {
  assert.equal(normalizePhone("(123) 456-7890"), "1234567890");
});
test("chat editing is allowed at the edit-window boundary", () => {
  const created = "2026-01-01T00:00:00.000Z";
  assert.equal(isWithinChatMessageEditWindow(created, Date.parse(created) + CHAT_MESSAGE_EDIT_WINDOW_MS), true);
});
test("chat editing is rejected after the edit window", () => {
  const created = "2026-01-01T00:00:00.000Z";
  assert.equal(isWithinChatMessageEditWindow(created, Date.parse(created) + CHAT_MESSAGE_EDIT_WINDOW_MS + 1), false);
});
test("invalid chat timestamps are rejected", () => {
  assert.equal(isWithinChatMessageEditWindow("invalid", 0), false);
  assert.equal(isWithinChatMessageRestoreWindow("invalid", null, 0), false);
});
test("deleted messages default to the retention period", () => {
  const deleted = "2026-01-01T00:00:00.000Z";
  assert.equal(chatMessageDeleteExpiresAt(deleted), Date.parse(deleted) + CHAT_MESSAGE_DELETE_RETENTION_MS);
});
test("explicit message purge time takes precedence", () => {
  const deleted = "2026-01-01T00:00:00.000Z";
  const expiry = "2026-01-01T01:00:00.000Z";
  assert.equal(chatMessageDeleteExpiresAt(deleted, expiry), Date.parse(expiry));
});
test("restore is available before, but not at, expiry", () => {
  const deleted = "2026-01-01T00:00:00.000Z";
  const expiry = "2026-01-01T01:00:00.000Z";
  assert.equal(isWithinChatMessageRestoreWindow(deleted, expiry, Date.parse(expiry) - 1), true);
  assert.equal(isWithinChatMessageRestoreWindow(deleted, expiry, Date.parse(expiry)), false);
});
test("byte counts use binary thresholds", () => {
  assert.equal(formatBytes(1023), "1023 B");
  assert.equal(formatBytes(1024), "1.0 KB");
  assert.equal(formatBytes(1024 ** 2), "1.0 MB");
  assert.equal(formatBytes(1024 ** 3), "1.0 GB");
});
test("invalid date yields an empty input value", () => {
  assert.equal(toDateTimeLocalValue("invalid"), "");
  assert.equal(toDateTimeLocalValue(null), "");
});
test("INR and NZD are supported currencies", () => {
  const codes = CURRENCIES.map((currency) => currency.code);
  assert.ok(codes.includes("INR"));
  assert.ok(codes.includes("NZD"));
});
test("preview supports known document types", () => {
  assert.equal(previewType("report.PDF", null), "pdf");
  assert.equal(previewType("picture.jpg", null), "image");
  assert.equal(previewType("report.docx", null), "docx");
  assert.equal(previewType("slides.pptx", null), "pptx");
  assert.equal(previewType("notes.md", null), "text");
});
test("preview rejects unrecognized file types", () => {
  assert.equal(previewType("program.exe", "application/octet-stream"), "unsupported");
});
