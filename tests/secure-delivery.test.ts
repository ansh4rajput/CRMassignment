import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canDownloadDelivery,
  canPreviewDeliveryPage,
  automaticPreviewPlan,
  describeAutomaticPreview,
  deliveryFileFormat,
  requireDownloadableDeliveryFile,
  type SecureDelivery,
  type SecureDeliveryPdf,
} from "../src/lib/secure-delivery.ts";
import {
  inspectDeliveryPdf,
  renderDeliveryPreviews,
} from "../src/lib/secure-delivery-pdf.server.ts";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import JSZip from "jszip";
import { validateOfficeFile } from "../src/lib/secure-delivery-office.server.ts";

const pending: SecureDeliveryPdf = {
  format: "pdf",
  page_count: 7,
  preview_pages: [1, 2, 3],
  preview_mode: "automatic_30",
};

test("original requires both verified payment and explicit approval", () => {
  for (const paid of [false, true])
    for (const approved of [false, true]) {
      assert.equal(canDownloadDelivery({ paid, approved }), paid && approved);
    }
});

test("a mixed delivery applies the same gate to every file and scopes access to the message", () => {
  const delivery: SecureDelivery = {
    message_id: "message",
    paid: false,
    approved: false,
    files: [
      { ...pending, id: "pdf", file_name: "final.pdf" },
      { id: "word", file_name: "final.docx", format: "docx" },
      { id: "powerpoint", file_name: "final.pptx", format: "pptx" },
    ],
  };
  const unlocked = { ...delivery, paid: true, approved: true };
  for (const file of delivery.files) {
    for (const state of [delivery, { ...delivery, paid: true }, { ...delivery, approved: true }]) {
      assert.throws(
        () => requireDownloadableDeliveryFile(state, file.id, false, "download"),
        /Payment and admin approval/,
      );
    }
    assert.equal(requireDownloadableDeliveryFile(unlocked, file.id, false, "download"), file);
  }
  assert.throws(
    () => requireDownloadableDeliveryFile(unlocked, "another-messages-file", false, "download"),
    /not found/,
  );
  assert.throws(
    () => requireDownloadableDeliveryFile(unlocked, "word", false, "inline"),
    /Only PDFs/,
  );
  assert.equal(requireDownloadableDeliveryFile(unlocked, "pdf", false, "inline").format, "pdf");
});

test("automatic preview authorization rejects all pages beyond 30% even if a bad row lists extra pages", () => {
  for (const page of [1, 2]) assert.ok(canPreviewDeliveryPage(pending, page));
  for (const page of [0, 3, 4, 5, 6, 7, 8, 1.1, -1]) {
    assert.equal(canPreviewDeliveryPage(pending, page), false);
  }
  assert.equal(canPreviewDeliveryPage({ ...pending, preview_pages: [1, 2, 3, 4] }, 4), false);
  const legacy: SecureDeliveryPdf = {
    ...pending,
    preview_mode: "manual",
    preview_pages: [1, 5],
  };
  assert.ok(canPreviewDeliveryPage(legacy, 1));
  assert.equal(canPreviewDeliveryPage(legacy, 5), false);
  assert.equal(canPreviewDeliveryPage(legacy, 2), false);
});

test("preview plan limits every supported PDF to the first 30% of whole pages", () => {
  for (let count = 1; count <= 200; count++) {
    const plan = automaticPreviewPlan(count);
    const visible = Math.floor((count * 30) / 100);
    assert.equal(
      plan.reduce((sum, p) => sum + p.percent, 0),
      visible * 100,
    );
    assert.equal(plan.length, visible);
    assert.deepEqual(
      plan.map((p) => p.page),
      Array.from({ length: visible }, (_, i) => i + 1),
    );
    assert.ok(plan.every((p) => p.percent === 100));
  }
  assert.deepEqual(automaticPreviewPlan(1), []);
  assert.deepEqual(automaticPreviewPlan(7), [
    { page: 1, percent: 100 },
    { page: 2, percent: 100 },
  ]);
  assert.deepEqual(automaticPreviewPlan(10), [
    { page: 1, percent: 100 },
    { page: 2, percent: 100 },
    { page: 3, percent: 100 },
  ]);
  assert.equal(describeAutomaticPreview(7), "Pages 1–2");
  assert.equal(describeAutomaticPreview(1), "No complete pages");
  for (const count of [0, 201, -1, 2.5]) assert.throws(() => automaticPreviewPlan(count));
});

// Self-contained PDF with distinct colored pages and a bright blue strip at
// the bottom. An allowed whole page must retain that strip.
function samplePdf(count = 6) {
  const objects: string[] = [];
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  const kids = Array.from({ length: count }, (_, i) => `${i * 2 + 3} 0 R`).join(" ");
  objects.push(`<< /Type /Pages /Count ${count} /Kids [${kids}] >>`);
  for (let page = 1; page <= count; page++) {
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 250 300] /Resources << >> /Contents ${page * 2 + 2} 0 R >>`,
    );
    const content = `${page / count} 0.7 0.3 rg 0 0 250 300 re f\n0 0 1 rg 0 0 250 20 re f\n`;
    objects.push(`<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}endstream`);
  }
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const [index, value] of objects.entries()) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${value}\nendobj\n`;
  }
  const crossRef = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${crossRef}\n%%EOF\n`;
  return Buffer.from(pdf);
}

async function pixelStats(bytes: Buffer) {
  assert.equal(bytes[0], 0xff);
  assert.equal(bytes[1], 0xd8);
  assert.equal(bytes[bytes.length - 1], 0xd9);
  assert.equal(bytes.includes(Buffer.from("%PDF-")), false);
  const image = await loadImage(bytes);
  const canvas = createCanvas(image.width, image.height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0);
  const { data } = ctx.getImageData(0, 0, image.width, image.height);
  let blue = 0,
    watermark = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 2] > 180 && data[i] < 30 && data[i + 1] < 30) blue++;
    if (Math.abs(data[i] - data[0]) > 15 && data[i + 2] < 160) watermark++;
  }
  return {
    width: image.width,
    height: image.height,
    blue,
    watermark,
    red: data[0],
  };
}

test("six-page PDF renders one full watermarked JPEG, preserving the original", async () => {
  const original = samplePdf();
  const saved = Buffer.from(original);
  assert.equal(await inspectDeliveryPdf(original), 6);
  const result = await renderDeliveryPreviews(original);
  assert.equal(result.pageCount, 6);
  assert.deepEqual(
    result.previews.map((p) => p.page),
    [1],
  );
  assert.deepEqual(original, saved);
  const full = await pixelStats(result.previews[0].bytes);
  assert.equal(full.height, 1400);
  assert.ok(full.blue > 1000, "full page contains blue bottom strip");
  assert.ok(full.watermark > 100, "page includes baked-in watermark");
});

test("ten-page PDF renders distinct complete pages 1–3", async () => {
  const result = await renderDeliveryPreviews(samplePdf(10));
  assert.deepEqual(
    result.previews.map((p) => p.page),
    [1, 2, 3],
  );
  const stats = await Promise.all(result.previews.map((p) => pixelStats(p.bytes)));
  assert.ok(stats.every((page) => page.height === 1400 && page.blue > 1000));
  assert.ok(stats[0].red < stats[1].red && stats[1].red < stats[2].red);
});

test("a one-page PDF remains locked until approval", async () => {
  const { pageCount, previews } = await renderDeliveryPreviews(samplePdf(1));
  assert.equal(pageCount, 1);
  assert.deepEqual(previews, []);
});

test("malformed PDF cannot be rendered", async () => {
  await assert.rejects(inspectDeliveryPdf(Buffer.from("not a PDF")));
  await assert.rejects(renderDeliveryPreviews(Buffer.from("not a PDF")));
});

test("secure file picker recognizes only supported filenames", () => {
  for (const extension of ["PDF", "doc", "DOCX", "ppt", "PPTX"]) {
    assert.equal(deliveryFileFormat(`Final.${extension}`), extension.toLowerCase());
  }
  for (const name of ["Final.xlsx", "Final.pdf.exe", "folder/Final.docx", "Final\n.pptx", ".pdf"]) {
    assert.equal(deliveryFileFormat(name), undefined);
  }
});

test("a PDF exceeding the remaining batch page limit is rejected", async () => {
  await assert.rejects(renderDeliveryPreviews(samplePdf(10), 9), /200 pages combined/);
});

test("Office formats are checked against the uploaded bytes", async () => {
  for (const [format, mainPart] of [
    ["docx", "word/document.xml"],
    ["pptx", "ppt/presentation.xml"],
  ] as const) {
    const zip = new JSZip();
    zip.file("[Content_Types].xml", "<Types/>");
    zip.file("_rels/.rels", "<Relationships/>");
    zip.file(mainPart, "<Document/>");
    const bytes = await zip.generateAsync({ type: "nodebuffer" });
    await validateOfficeFile(bytes, format);
    await assert.rejects(validateOfficeFile(bytes, format === "docx" ? "pptx" : "docx"), /valid/);
    await assert.rejects(validateOfficeFile(samplePdf(), format), /valid/);
  }
  for (const [format, stream] of [
    ["doc", "WordDocument"],
    ["ppt", "PowerPoint Document"],
  ] as const) {
    const bytes = Buffer.alloc(1024);
    bytes.write("d0cf11e0a1b11ae1", "hex");
    const name = Buffer.from(`${stream}\0`, "utf16le");
    name.copy(bytes, 512);
    bytes.writeUInt16LE(name.length, 512 + 64);
    bytes[512 + 66] = 2;
    await validateOfficeFile(bytes, format);
    await assert.rejects(validateOfficeFile(bytes, format === "doc" ? "ppt" : "doc"), /valid/);
  }
});
