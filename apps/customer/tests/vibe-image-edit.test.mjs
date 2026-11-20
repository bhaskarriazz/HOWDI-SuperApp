import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { vibeImageForUpload } from "../src/v8/connect/vibeImageEdit.mjs";

const here = dirname(fileURLToPath(import.meta.url));

test("Vibe photo edits use the validated local image output without publishing or watermarking", () => {
  const blob = new Blob(["image"], { type: "image/webp" });
  const dataUrl = "data:image/webp;base64,aW1hZ2U=";
  assert.deepEqual(vibeImageForUpload({
    blob,
    dataUrl,
    width: 640,
    height: 480,
    sizeBytes: blob.size,
  }), {
    name: "howdi-image.webp",
    type: "image/webp",
    size: blob.size,
    dataUrl,
  });
  assert.throws(() => vibeImageForUpload({
    blob,
    dataUrl,
    width: 640,
    height: 480,
    sizeBytes: blob.size + 1,
  }), /edited image is not ready/i);

  const source = readFileSync(join(here, "../src/v8/connect/VibeCreateV2.jsx"), "utf8");
  assert.match(source, /s === "Edit" && isImg/);
  assert.match(source, /isCurrent=\{\(\) => ownerRef\.current === editing\.owner\}/);
  assert.match(source, /watermark=\{\{ enabled: false \}\}/);
  assert.match(source, /setMedia\(vibeImageForUpload\(result\)\)/);
});
