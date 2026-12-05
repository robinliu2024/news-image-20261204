// news-image-20261204 — "Sum up 4 December's world news in one image"
//
// The entry is a newspaper front page for Friday 4 December 2026, held in
// this repository as entry.png. This program's whole job is to place that
// image at /output/entry.png, after checking it against the competition's
// limits: a whole PNG, at most 1 MiB, at most 1024 by 1024 pixels.
//
// The check walks the PNG chunk by chunk rather than trusting the header:
// every chunk's declared length must stay inside the file, every chunk's
// CRC must match its bytes, there must be image data, and the file must end
// exactly at IEND. A truncated or corrupted image therefore fails here with
// a plain message instead of reaching the judge broken.
//
// It uses only the Node standard library, touches no network, and reads no
// clock and no randomness, so two runs write exactly the same bytes.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MAX_BYTES = 1024 * 1024; // 1 MiB
const MAX_SIDE = 1024; // pixels, either dimension

// The eight bytes every PNG file starts with.
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Colour types the PNG specification defines: greyscale, truecolour,
// indexed, greyscale+alpha, truecolour+alpha.
const COLOUR_TYPES = new Set([0, 2, 3, 4, 6]);

class EntryError extends Error {}

// CRC-32 (the PNG/zlib polynomial), table-driven so the program needs no
// compression library just to verify checksums.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

// Validate the whole PNG structure and return its dimensions. Each chunk is
// a 4-byte big-endian length, a 4-letter type, that many data bytes, and a
// 4-byte CRC over the type and data together.
function inspectPng(bytes: Buffer): { width: number; height: number } {
  if (bytes.length < PNG_SIGNATURE.length || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) {
    throw new EntryError("entry.png does not start with a PNG signature");
  }

  let offset = PNG_SIGNATURE.length;
  let width = 0;
  let height = 0;
  let sawImageData = false;
  let sawEnd = false;

  while (offset < bytes.length) {
    if (bytes.length - offset < 12) {
      throw new EntryError(`entry.png is truncated: ${bytes.length - offset} stray bytes after the last whole chunk`);
    }
    const length = bytes.readUInt32BE(offset);
    const type = bytes.toString("ascii", offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > bytes.length) {
      throw new EntryError(`entry.png is truncated: chunk ${type} claims ${length} bytes but the file ends first`);
    }
    const storedCrc = bytes.readUInt32BE(dataEnd);
    if (crc32(bytes.subarray(offset + 4, dataEnd)) !== storedCrc) {
      throw new EntryError(`entry.png is corrupt: chunk ${type} fails its CRC check`);
    }

    if (offset === PNG_SIGNATURE.length && type !== "IHDR") {
      throw new EntryError(`entry.png starts with chunk ${type}, not IHDR`);
    }
    if (type === "IHDR") {
      if (length !== 13) throw new EntryError(`entry.png has an IHDR of ${length} bytes, not 13`);
      width = bytes.readUInt32BE(dataStart);
      height = bytes.readUInt32BE(dataStart + 4);
      const colourType = bytes[dataStart + 9];
      const compression = bytes[dataStart + 10];
      const filter = bytes[dataStart + 11];
      const interlace = bytes[dataStart + 12];
      if (width === 0 || height === 0) {
        throw new EntryError(`entry.png claims a ${width}x${height} image; neither side may be zero`);
      }
      if (!COLOUR_TYPES.has(colourType)) {
        throw new EntryError(`entry.png uses undefined PNG colour type ${colourType}`);
      }
      if (compression !== 0 || filter !== 0 || interlace > 1) {
        throw new EntryError("entry.png uses a compression, filter or interlace method PNG does not define");
      }
    } else if (type === "IDAT") {
      sawImageData = true;
    } else if (type === "IEND") {
      sawEnd = true;
      offset = dataEnd + 4;
      break;
    }
    offset = dataEnd + 4;
  }

  if (!sawImageData) throw new EntryError("entry.png contains no IDAT image data");
  if (!sawEnd) throw new EntryError("entry.png never reaches its IEND chunk");
  if (offset !== bytes.length) {
    throw new EntryError(`entry.png has ${bytes.length - offset} bytes trailing after IEND`);
  }
  return { width, height };
}

function main(): void {
  // The image sits next to this program in the repository root.
  const sourcePath = join(import.meta.dirname, "entry.png");
  let image: Buffer;
  try {
    image = readFileSync(sourcePath);
  } catch {
    throw new EntryError(`cannot read ${sourcePath}; entry.png must sit beside main.ts`);
  }

  if (image.length > MAX_BYTES) {
    throw new EntryError(`entry.png is ${image.length} bytes, over the 1 MiB limit`);
  }
  const { width, height } = inspectPng(image);
  if (width > MAX_SIDE || height > MAX_SIDE) {
    throw new EntryError(`entry.png is ${width}x${height}, over the 1024x1024 limit`);
  }

  // An OUTPUT_DIR set but left blank means the same as unset.
  const requested = process.env.OUTPUT_DIR?.trim();
  const outputDir = requested ? requested : "/output";
  mkdirSync(outputDir, { recursive: true });
  const outputPath = join(outputDir, "entry.png");
  writeFileSync(outputPath, image);

  // Read the copy back and compare, so a short or garbled write fails loudly
  // here instead of reaching the judge as a broken image.
  const written = readFileSync(outputPath);
  if (!written.equals(image)) {
    throw new EntryError("the copy at the output path does not match entry.png byte for byte");
  }

  console.log(`wrote ${outputPath} (${image.length} bytes, ${width}x${height})`);
}

try {
  main();
} catch (error) {
  // One plain line and a non-zero exit: enough for a human or a harness to
  // see what is wrong, without a stack trace.
  const message = error instanceof Error ? error.message : String(error);
  console.error(`news-image-20261204: ${message}`);
  process.exitCode = 1;
}
