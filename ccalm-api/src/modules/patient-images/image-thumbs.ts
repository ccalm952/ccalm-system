import { randomUUID } from "node:crypto";
import { existsSync, renameSync, unlinkSync } from "node:fs";
import sharp from "sharp";

export const THUMB_MAX_EDGE = 320;
export const THUMB_MIME = "image/jpeg";

export function thumbStorageKey(storageKey: string) {
  return `${storageKey}.thumb.jpg`;
}

export function isPatientImageMime(mimeType: string) {
  return mimeType.startsWith("image/");
}

export async function writeThumbnail(srcPath: string, destPath: string) {
  const tmpPath = `${destPath}.${randomUUID()}.tmp`;
  try {
    await sharp(srcPath, { failOn: "none" })
      .rotate()
      .resize({
        width: THUMB_MAX_EDGE,
        height: THUMB_MAX_EDGE,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: 80 })
      .toFile(tmpPath);
    if (existsSync(destPath)) {
      unlinkSync(tmpPath);
      return;
    }
    try {
      renameSync(tmpPath, destPath);
    } catch (e) {
      if (existsSync(destPath)) {
        if (existsSync(tmpPath)) unlinkSync(tmpPath);
        return;
      }
      throw e;
    }
  } catch (e) {
    if (existsSync(tmpPath)) unlinkSync(tmpPath);
    throw e;
  }
}
