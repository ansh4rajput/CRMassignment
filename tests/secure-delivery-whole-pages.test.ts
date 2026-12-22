import assert from "node:assert/strict";
import test from "node:test";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import {
  automaticPreviewPlan,
  availablePreviewPages,
  canDownloadDelivery,
  canPreviewDeliveryPage,
  PREVIEW_WATERMARK,
  type SecureDelivery,
} from "../src/lib/secure-delivery.ts";
import {
  inspectDeliveryPdf,
  renderDeliveryPreviews,
} from "../src/lib/secure-delivery-pdf.server.ts";

// Real PDF fixture, including a different label on each page. No additional
// test package or database credentials are required.
function makePdf(pageCount: number): Uint8Array {
  const objects: string[] = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Count ${pageCount} /Kids [${Array.from(
      { length: pageCount },
      (_, i) => `${4 + i * 2} 0 R`,
    ).join(" ")}] >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  for (let i = 0; i < pageCount; i++) {
    const content = `BT /F1 24 Tf 30 200 Td (Fixture page ${i + 1}) Tj ET`;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 320 400] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`,
      `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`,
    );
  }
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  pdf += offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`)
    .join("");
  pdf += `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new Uint8Array(Buffer.from(pdf));
}

function delivery(
  pageCount: number,
  overrides: Partial<SecureDelivery> = {},
): SecureDelivery {
  return {
    message_id: "fixture",
    file_name: "assignment.pdf",
    page_count: pageCount,
    // Simulate the earlier SQL RPC, which stored the extra partial page.
    preview_pages: Array.from(
      { length: Math.ceil(pageCount * 0.3) },
      (_, i) => i + 1,
    ),
    preview_mode: "automatic_30",
    paid: false,
    approved: false,
    ...overrides,
  };
}

test("whole-page policy never exceeds 30% for any permitted PDF size", () => {
  for (let pageCount = 1; pageCount <= 200; pageCount++) {
    const count = Math.floor((pageCount * 30) / 100);
    const plan = automaticPreviewPlan(pageCount);
    assert.equal(plan.length, count);
    assert.deepEqual(
      plan,
      Array.from({ length: count }, (_, i) => ({ page: i + 1, percent: 100 })),
    );
    const record = delivery(pageCount);
    assert.equal(availablePreviewPages(record).length, count);
    for (let page = 1; page <= pageCount; page++) {
      assert.equal(canPreviewDeliveryPage(record, page), page <= count);
    }
  }
  assert.equal(automaticPreviewPlan(100).length, 30);
  for (const count of [0, 201, 2.5, NaN])
    assert.throws(() => automaticPreviewPlan(count));
});

test("legacy/manual metadata cannot authorize a locked or invalid page", () => {
  const record = delivery(10, {
    preview_mode: "manual",
    preview_pages: [9, 3, 2, 2, -1, 0, 4, 99, 1.5],
  });
  assert.deepEqual(availablePreviewPages(record), [2, 3]);
  assert.equal(canPreviewDeliveryPage(record, 1), false);
  assert.equal(canPreviewDeliveryPage(record, 4), false);
  assert.equal(canPreviewDeliveryPage(record, 9), false);
});

test("original view/download requires BOTH flags for clients", () => {
  for (const paid of [false, true]) {
    for (const approved of [false, true]) {
      assert.equal(canDownloadDelivery({ paid, approved }), paid && approved);
    }
  }
});

test("actual PDF renderer generates only complete allowed pages, with branded watermark", async () => {
  assert.equal(PREVIEW_WATERMARK, "ASSESSMENT COMPANY 3@M");
  const bytes = makePdf(7);
  const savedBytes = bytes.slice();
  assert.equal(await inspectDeliveryPdf(bytes), 7);
  const result = await renderDeliveryPreviews(bytes);
  assert.equal(result.pageCount, 7);
  assert.deepEqual(
    result.previews.map((entry) => entry.page),
    [1, 2],
  );
  assert.deepEqual(bytes, savedBytes);
  for (const entry of result.previews) {
    const image = await loadImage(entry.bytes);
    assert.equal(image.height, 1400);
    assert.equal(image.width, 1120);
    const canvas = createCanvas(image.width, image.height);
    const context = canvas.getContext("2d");
    context.drawImage(image, 0, 0);
    const rgba = context.getImageData(0, 0, image.width, image.height).data;
    let redPixels = 0;
    for (let i = 0; i < rgba.length; i += 4) {
      if (rgba[i] - rgba[i + 1] > 12 && rgba[i] - rgba[i + 2] > 12) redPixels++;
    }
    assert.ok(redPixels > 100, "watermark is baked into image pixels");
  }
});

test("a 3-page PDF generates no previews but can still be delivered", async () => {
  const result = await renderDeliveryPreviews(makePdf(3));
  assert.equal(result.pageCount, 3);
  assert.deepEqual(result.previews, []);
});

test("100-page PDF renders exactly pages 1 through 30", async () => {
  const result = await renderDeliveryPreviews(makePdf(100));
  assert.equal(result.pageCount, 100);
  assert.deepEqual(
    result.previews.map((entry) => entry.page),
    Array.from({ length: 30 }, (_, i) => i + 1),
  );
});
