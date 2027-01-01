import { describe, expect, it } from "vitest";

import { findSameDayRecord } from "./same-day-record";

const records = [
  { id: 1, visitDate: "2026-12-01" },
  { id: 2, visitDate: "2026-12-02" },
];

describe("findSameDayRecord", () => {
  it("找到当天已有病历", () => {
    expect(findSameDayRecord(records, "2026-12-01")?.id).toBe(1);
  });

  it("编辑时排除自己", () => {
    expect(findSameDayRecord(records, "2026-12-01", 1)).toBeUndefined();
  });

  it("没有同日病历时返回空", () => {
    expect(findSameDayRecord(records, "2026-12-03")).toBeUndefined();
  });
});
