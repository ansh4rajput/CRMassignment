import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canDownloadDelivery,
  canPreviewDeliveryPage,
  automaticPreviewPlan,
  describeAutomaticPreview,
  type SecureDelivery,
} from "../src/lib/secure-delivery.ts";
import {
  inspectDeliveryPdf,
  renderDeliveryPreviews,
} from "../src/lib/secure-delivery-pdf.server.ts";
import { createCanvas, loadImage } from "@napi-rs/canvas";

const pending: SecureDelivery = {
  message_id: "test",
  file_name: "test.pdf",
  page_count: 7,
  preview_pages: [1, 2, 3],
  preview_mode: "automatic_30",
  paid: false,
  approved: false,
};

test("original requires both verified payment and explicit approval", () => {
  for (const paid of [false, true])
    for (const approved of [false, true]) {
      assert.equal(canDownloadDelivery({ paid, approved }), paid && approved);
    }
});

test("automatic preview authorization rejects all pages beyond 30% even if a bad row lists extra pages", () => {
  for (const page of [1, 2, 3])
    assert.ok(canPreviewDeliveryPage(pending, page));
  for (const page of [0, 4, 5, 6, 7, 8, 1.1, -1]) {
    assert.equal(canPreviewDeliveryPage(pending, page), false);
  }
  assert.equal(
    canPreviewDeliveryPage({ ...pending, preview_pages: [1, 2, 3, 4] }, 4),
    false,
  );
  const legacy: SecureDelivery = {
    ...pending,
    preview_mode: "manual",
    preview_pages: [1, 5],
  };
  assert.ok(canPreviewDeliveryPage(legacy, 5));
  assert.equal(canPreviewDeliveryPage(legacy, 2), false);
});

test("preview plan is exactly 30% in page equivalents for every supported length", () => {
  for (let count = 1; count <= 200; count++) {
    const plan = automaticPreviewPlan(count);
    assert.equal(
      plan.reduce((sum, p) => sum + p.percent, 0),
      count * 30,
    );
    assert.equal(plan.length, Math.ceil(count * 0.3));
    assert.deepEqual(
      plan.map((p) => p.page),
      Array.from({ length: plan.length }, (_, i) => i + 1),
    );
    assert.ok(plan.slice(0, -1).every((p) => p.percent === 100));
    assert.ok(
      plan[plan.length - 1].percent >= 10 &&
        plan[plan.length - 1].percent <= 100,
    );
  }
  assert.deepEqual(automaticPreviewPlan(1), [{ page: 1, percent: 30 }]);
  assert.deepEqual(automaticPreviewPlan(7), [
    { page: 1, percent: 100 },
    { page: 2, percent: 100 },
    { page: 3, percent: 10 },
  ]);
  assert.deepEqual(automaticPreviewPlan(10), [
    { page: 1, percent: 100 },
    { page: 2, percent: 100 },
    { page: 3, percent: 100 },
  ]);
  assert.equal(describeAutomaticPreview(7), "pages 1–2 and top 10% of page 3");
  for (const count of [0, 201, -1, 2.5])
    assert.throws(() => automaticPreviewPlan(count));
});

// Self-contained PDF with distinct colored pages and a bright blue strip at
// each page bottom. The partial preview must never include the bottom strip.
function samplePdf(count = 6) {
  const objects: string[] = [];
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  const kids = Array.from({ length: count }, (_, i) => `${i * 2 + 3} 0 R`).join(
    " ",
  );
  objects.push(`<< /Type /Pages /Count ${count} /Kids [${kids}] >>`);
  for (let page = 1; page <= count; page++) {
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 250 300] /Resources << >> /Contents ${page * 2 + 2} 0 R >>`,
    );
    const content = `${page / count} 0.7 0.3 rg 0 0 250 300 re f\n0 0 1 rg 0 0 250 20 re f\n`;
    objects.push(
      `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}endstream`,
    );
  }
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const [index, value] of objects.entries()) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${value}\nendobj\n`;
  }
  const crossRef = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1))
    pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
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

test("six-page PDF renders one full page and the top 80% of page two as watermarked JPEGs, preserving original", async () => {
  const original = samplePdf();
  const saved = Buffer.from(original);
  assert.equal(await inspectDeliveryPdf(original), 6);
  const result = await renderDeliveryPreviews(original, "test");
  assert.equal(result.pageCount, 6);
  assert.deepEqual(
    result.previews.map((p) => p.page),
    [1, 2],
  );
  assert.deepEqual(original, saved);
  const full = await pixelStats(result.previews[0].bytes);
  const crop = await pixelStats(result.previews[1].bytes);
  assert.equal(crop.width, full.width);
  assert.equal(crop.height, Math.floor(full.height * 0.8));
  assert.ok(full.blue > 1000, "full page contains blue bottom strip");
  assert.equal(crop.blue, 0, "hidden bottom strip must not be in the JPEG");
  assert.ok(crop.watermark > 100, "cropped page includes baked-in watermark");
  assert.ok(full.red < crop.red, "different real pages rendered");
});

test("even a one-page PDF never exposes the entire page", async () => {
  const { previews } = await renderDeliveryPreviews(samplePdf(1), "test");
  assert.deepEqual(
    previews.map((p) => p.page),
    [1],
  );
  const stats = await pixelStats(previews[0].bytes);
  assert.equal(stats.height, 420); // 30% of 1400-pixel full page
  assert.equal(stats.blue, 0);
  assert.ok(stats.watermark > 100);
});

test("malformed PDF cannot be rendered", async () => {
  await assert.rejects(inspectDeliveryPdf(Buffer.from("not a PDF")));
  await assert.rejects(
    renderDeliveryPreviews(Buffer.from("not a PDF"), "test"),
  );
});
