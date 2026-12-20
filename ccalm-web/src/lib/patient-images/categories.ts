export const PATIENT_IMAGE_CATEGORIES = [
  {
    value: "face",
    label: "面像照",
    children: [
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
  },
  {
    value: "intraoral",
    label: "口内照",
    children: ["上牙列", "口内右侧位", "口内正位", "口内左侧位", "下牙列"],
  },
  {
    value: "cbct",
    label: "CBCT",
    children: ["全景片", "侧位片"],
  },
  {
    value: "periapical",
    label: "小牙片",
    children: ["根尖片", "左侧咬合翼片", "右侧咬合翼片"],
  },
] as const;

export type PatientImageCategory =
  (typeof PATIENT_IMAGE_CATEGORIES)[number]["value"];

export const PATIENT_IMAGE_CARD_WIDTH_CLASS = "w-36";

export function patientImageCategoryLabel(value: string) {
  return (
    PATIENT_IMAGE_CATEGORIES.find((item) => item.value === value)?.label ??
    value
  );
}

export function patientImageSubcategories(value: string): readonly string[] {
  return (
    PATIENT_IMAGE_CATEGORIES.find((item) => item.value === value)?.children ??
    []
  );
}

export function patientImagePickerText(subcategory: string) {
  return subcategory || "请选择";
}

export function formatPatientImageUploadTime(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export type PatientImage = {
  id: number;
  patientId: number;
  visitId: number | null;
  category: PatientImageCategory;
  subcategory: string;
  takenDate: string;
  originalName: string;
  mimeType: string;
  size: number;
  remark: string;
  createdAt: string;
};

export type PatientImagesResponse = {
  usedBytes: number;
  images: PatientImage[];
};

export function formatStorageSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function isImageMime(mimeType: string) {
  return mimeType.startsWith("image/");
}
