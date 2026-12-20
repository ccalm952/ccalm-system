import { describe, expect, it } from "vitest";

import { normalizeRecordImageIds } from "./record-images";

describe("normalizeRecordImageIds", () => {
  it("保留顺序并去掉重复和非法值", () => {
    expect(normalizeRecordImageIds([3, 1, 3, 0, -2, 1.5, 2])).toEqual([
      3, 1, 2,
    ]);
  });

  it("非数组返回空", () => {
    expect(normalizeRecordImageIds(undefined)).toEqual([]);
    expect(normalizeRecordImageIds(null)).toEqual([]);
  });
});
