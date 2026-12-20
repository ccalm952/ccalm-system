export const PATIENT_IMAGE_CATEGORIES = [
  "face",
  "intraoral",
  "cbct",
  "periapical",
] as const;

export type PatientImageCategory = (typeof PATIENT_IMAGE_CATEGORIES)[number];

export const PATIENT_IMAGE_SUBCATEGORIES: Record<
  PatientImageCategory,
  readonly string[]
> = {
  face: [
    "右侧位",
    "右侧微笑",
    "右45度",
    "右45度微笑",
    "正面",
    "正面微笑",
    "左45度微笑",
    "左45度",
    "左侧微笑",
    "左侧位",
  ],
  intraoral: ["上牙列", "口内右侧位", "口内正位", "口内左侧位", "下牙列"],
  cbct: ["全景片", "侧位片"],
  periapical: ["根尖片", "左侧咬合翼片", "右侧咬合翼片"],
};

export function isPatientImageCategory(
  value: string,
): value is PatientImageCategory {
  return (PATIENT_IMAGE_CATEGORIES as readonly string[]).includes(value);
}

export function isPatientImageSubcategory(
  category: string,
  subcategory: string,
) {
  if (!isPatientImageCategory(category)) return false;
  if (!subcategory) return true;
  return PATIENT_IMAGE_SUBCATEGORIES[category].includes(subcategory);
}

export const IMAGE_MIME_EXTENSIONS = new Map([
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"],
  ["image/gif", ".gif"],
  ["image/bmp", ".bmp"],
  ["image/tiff", ".tif"],
]);

export const FILE_MIME_EXTENSIONS = new Map([
  ...IMAGE_MIME_EXTENSIONS,
  ["application/pdf", ".pdf"],
]);

export const PATIENT_IMAGE_MAX_BYTES = 50 * 1024 * 1024;
export const PATIENT_IMAGE_MAX_COUNT = 30;

export function extensionForMime(mimeType: string, allowPdf: boolean) {
  const table = allowPdf ? FILE_MIME_EXTENSIONS : IMAGE_MIME_EXTENSIONS;
  return table.get(mimeType) ?? null;
}

export function decodeUploadName(name: string) {
  try {
    const decoded = Buffer.from(name, "latin1").toString("utf8");
    if (decoded.includes("\uFFFD")) return name;
    return decoded;
  } catch {
    return name;
  }
}
