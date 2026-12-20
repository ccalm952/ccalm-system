import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, it } from "vitest";

import {
  isPatientImageMime,
  THUMB_MAX_EDGE,
  thumbStorageKey,
  writeThumbnail,
} from "./image-thumbs";

describe("thumbStorageKey", () => {
  it("在原文件名后追加缩略图后缀", () => {
    expect(thumbStorageKey("abc.jpg")).toBe("abc.jpg.thumb.jpg");
  });
});

describe("isPatientImageMime", () => {
  it("只把图片当成可生成缩略图", () => {
    expect(isPatientImageMime("image/jpeg")).toBe(true);
    expect(isPatientImageMime("application/pdf")).toBe(false);
  });
});

describe("writeThumbnail", () => {
  it("把大图缩到最长边不超过限制，并输出更小的 JPEG", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "ccalm-thumb-"));
    const src = path.join(dir, "src.jpg");
    const dest = path.join(dir, "src.jpg.thumb.jpg");
    try {
      await sharp({
        create: {
          width: 800,
          height: 600,
          channels: 3,
          background: { r: 180, g: 40, b: 40 },
        },
      })
        .jpeg()
        .toFile(src);
      await writeThumbnail(src, dest);
      const meta = await sharp(dest).metadata();
      expect(meta.format).toBe("jpeg");
      expect(meta.width).toBeLessThanOrEqual(THUMB_MAX_EDGE);
      expect(meta.height).toBeLessThanOrEqual(THUMB_MAX_EDGE);
      expect(Math.max(meta.width ?? 0, meta.height ?? 0)).toBe(THUMB_MAX_EDGE);
      expect(statSync(dest).size).toBeLessThan(statSync(src).size);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
