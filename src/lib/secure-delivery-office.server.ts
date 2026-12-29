import JSZip from "jszip";
import type { DeliveryFileFormat } from "./secure-delivery";

const oleSignature = Buffer.from("d0cf11e0a1b11ae1", "hex");

// Binary Office documents use compound-file directory entries. Check the
// format's identifying stream without opening or executing Office content.
function hasOfficeStream(bytes: Buffer, name: string): boolean {
  if (!bytes.subarray(0, oleSignature.length).equals(oleSignature)) return false;
  const streamName = Buffer.from(`${name}\0`, "utf16le");
  for (let offset = 512; offset + 128 <= bytes.length; offset += 128) {
    if (
      bytes[offset + 66] === 2 &&
      bytes.readUInt16LE(offset + 64) === streamName.length &&
      bytes.subarray(offset, offset + streamName.length).equals(streamName)
    )
      return true;
  }
  return false;
}

export async function validateOfficeFile(
  bytes: Buffer,
  format: Exclude<DeliveryFileFormat, "pdf">,
) {
  let valid = false;
  if (format === "doc" || format === "ppt") {
    valid = hasOfficeStream(bytes, format === "doc" ? "WordDocument" : "PowerPoint Document");
  } else {
    const mainPart = format === "docx" ? "word/document.xml" : "ppt/presentation.xml";
    try {
      // Inspect the package directory only. Download-only Office files never
      // need extraction or rendering on the server.
      const zip = await JSZip.loadAsync(bytes);
      valid =
        !!zip.file("[Content_Types].xml") && !!zip.file("_rels/.rels") && !!zip.file(mainPart);
    } catch {
      // A malformed package fails validation below.
    }
  }
  if (!valid) throw new Error(`Select a valid .${format} file.`);
}
