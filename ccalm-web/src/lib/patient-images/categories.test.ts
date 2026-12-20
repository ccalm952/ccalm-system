import { describe, expect, it } from "vitest";

import {
  formatPatientImageUploadTime,
  PATIENT_IMAGE_CATEGORIES,
  patientImageCategoryLabel,
  patientImagePickerText,
  patientImageSubcategories,
} from "./categories";

describe("PATIENT_IMAGE_CATEGORIES", () => {
  it("只保留面像照、口内照、CBCT、小牙片", () => {
    expect(PATIENT_IMAGE_CATEGORIES.map((item) => item.value)).toEqual([
      "face",
      "intraoral",
      "cbct",
      "periapical",
    ]);
    expect(PATIENT_IMAGE_CATEGORIES.map((item) => item.label)).toEqual([
      "面像照",
      "口内照",
      "CBCT",
      "小牙片",
    ]);
  });
});

describe("patientImageCategoryLabel", () => {
  it("使用面像照", () => {
    expect(patientImageCategoryLabel("face")).toBe("面像照");
    expect(patientImageCategoryLabel("cbct")).toBe("CBCT");
  });
});

describe("patientImageSubcategories", () => {
  it("口内照含下牙列", () => {
    expect(patientImageSubcategories("intraoral")).toEqual([
      "上牙列",
      "口内右侧位",
      "口内正位",
      "口内左侧位",
      "下牙列",
    ]);
  });

  it("全景片和侧位片归到 CBCT", () => {
    expect(patientImageSubcategories("cbct")).toEqual(["全景片", "侧位片"]);
    expect(patientImageSubcategories("periapical")).toEqual([
      "根尖片",
      "左侧咬合翼片",
      "右侧咬合翼片",
    ]);
    expect(patientImageSubcategories("xray")).toEqual([]);
  });
});

describe("patientImagePickerText", () => {
  it("未选小类时显示请选择", () => {
    expect(patientImagePickerText("")).toBe("请选择");
    expect(patientImagePickerText("口内正位")).toBe("口内正位");
  });
});

describe("formatPatientImageUploadTime", () => {
  it("格式化为日期和时间", () => {
    expect(formatPatientImageUploadTime("2023-12-02T06:44:00.000Z")).toMatch(
      /^2023-12-02 \d{2}:44$/,
    );
  });
});
