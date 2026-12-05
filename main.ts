// news-image-20261204 — "Sum up 4 December's world news in one image"
//
// The entry is a newspaper front page for Friday 4 December 2026, held in
// this repository as entry.png. This program's whole job is to place that
// image at /output/entry.png, after checking it against the competition's
// limits: a whole PNG, at most 1 MiB, at most 1024 by 1024 pixels.
//
// It uses only the Node 22 standard library, touches no network, and reads
// no clock and no randomness, so two runs write exactly the same bytes.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MAX_BYTES = 1024 * 1024; // 1 MiB
const MAX_SIDE = 1024; // pixels, either dimension

// The eight bytes every PNG file starts with.
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function fail(message: string): never {
  throw new Error(`news-image-20261204: ${message}`);
}

// Read the width and height out of the IHDR chunk, which the PNG spec puts
// first: 8 signature bytes, then a 4-byte length, the letters "IHDR", then
// width and height as big-endian 32-bit integers.
function pngDimensions(bytes: Buffer): { width: number; height: number } {
  if (bytes.length < 24 || !bytes.subarray(0, 8).equals(PNG_SIGNATURE)) {
    fail("entry.png does not start with a PNG signature");
  }
  if (bytes.toString("ascii", 12, 16) !== "IHDR") {
    fail("entry.png has no IHDR chunk where one belongs");
  }
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function main(): void {
  // The image sits next to this program in the repository root.
  const sourcePath = join(import.meta.dirname, "entry.png");
  const image = readFileSync(sourcePath);

  if (image.length > MAX_BYTES) {
    fail(`entry.png is ${image.length} bytes, over the 1 MiB limit`);
  }
  const { width, height } = pngDimensions(image);
  if (width > MAX_SIDE || height > MAX_SIDE) {
    fail(`entry.png is ${width}x${height}, over the 1024x1024 limit`);
  }

  const outputDir = process.env.OUTPUT_DIR ?? "/output";
  mkdirSync(outputDir, { recursive: true });
  const outputPath = join(outputDir, "entry.png");
  writeFileSync(outputPath, image);

  // Read the copy back and compare, so a short or garbled write fails loudly
  // here instead of reaching the judge as a broken image.
  const written = readFileSync(outputPath);
  if (!written.equals(image)) {
    fail("the copy at the output path does not match entry.png byte for byte");
  }

  console.log(`wrote ${outputPath} (${image.length} bytes, ${width}x${height})`);
}

main();
