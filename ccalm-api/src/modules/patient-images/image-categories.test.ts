import { describe, expect, it } from "vitest";

import {
  decodeUploadName,
  extensionForMime,
  isPatientImageCategory,
  isPatientImageSubcategory,
} from "./image-categories";

describe("isPatientImageCategory", () => {
  it("接受影像分类", () => {
    expect(isPatientImageCategory("cbct")).toBe(true);
    expect(isPatientImageCategory("face")).toBe(true);
    expect(isPatientImageCategory("intraoral")).toBe(true);
    expect(isPatientImageCategory("periapical")).toBe(true);
  });

  it("拒绝未知分类", () => {
    expect(isPatientImageCategory("all")).toBe(false);
    expect(isPatientImageCategory("")).toBe(false);
    expect(isPatientImageCategory("xray")).toBe(false);
    expect(isPatientImageCategory("facescan")).toBe(false);
    expect(isPatientImageCategory("other")).toBe(false);
  });
});

describe("isPatientImageSubcategory", () => {
  it("允许空小类", () => {
    expect(isPatientImageSubcategory("face", "")).toBe(true);
    expect(isPatientImageSubcategory("cbct", "")).toBe(true);
  });

  it("接受所属大类下的小类", () => {
    expect(isPatientImageSubcategory("face", "正面")).toBe(true);
    expect(isPatientImageSubcategory("intraoral", "上牙列")).toBe(true);
    expect(isPatientImageSubcategory("cbct", "侧位片")).toBe(true);
    expect(isPatientImageSubcategory("cbct", "全景片")).toBe(true);
    expect(isPatientImageSubcategory("periapical", "根尖片")).toBe(true);
  });

  it("拒绝其他大类的小类", () => {
    expect(isPatientImageSubcategory("face", "上牙列")).toBe(false);
    expect(isPatientImageSubcategory("cbct", "正面")).toBe(false);
    expect(isPatientImageSubcategory("xray", "侧位片")).toBe(false);
    expect(isPatientImageSubcategory("cbct", "关节片左")).toBe(false);
    expect(isPatientImageSubcategory("cbct", "CBCT")).toBe(false);
    expect(isPatientImageSubcategory("periapical", "小牙片1")).toBe(false);
    expect(isPatientImageSubcategory("periapical", "其他")).toBe(false);
    expect(isPatientImageSubcategory("all", "正面")).toBe(false);
  });
});

describe("extensionForMime", () => {
  it("影像上传只接受图片", () => {
    expect(extensionForMime("image/jpeg", false)).toBe(".jpg");
    expect(extensionForMime("application/pdf", false)).toBeNull();
  });

  it("文件上传接受图片和 PDF", () => {
    expect(extensionForMime("application/pdf", true)).toBe(".pdf");
    expect(extensionForMime("image/png", true)).toBe(".png");
  });

  it("拒绝 DICOM", () => {
    expect(extensionForMime("application/dicom", true)).toBeNull();
  });
});

describe("decodeUploadName", () => {
  it("把被当成 latin1 的中文文件名还原", () => {
    const garbled = Buffer.from("口内照.jpg", "utf8").toString("latin1");
    expect(decodeUploadName(garbled)).toBe("口内照.jpg");
  });

  it("普通英文文件名保持原样", () => {
    expect(decodeUploadName("photo.jpg")).toBe("photo.jpg");
  });
});
