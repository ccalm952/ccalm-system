import { describe, expect, it } from "vitest";

import {
  abutmentOptions,
  COVER_SCREW_OPTION,
  GRAFT_OPTIONS,
} from "./abutment-options";

describe("abutmentOptions", () => {
  it("没有记录时只有覆盖螺丝", () => {
    expect(abutmentOptions([])).toEqual([COVER_SCREW_OPTION]);
  });

  it("覆盖螺丝在首项，其后为填过的型号", () => {
    expect(abutmentOptions(["507", COVER_SCREW_OPTION, "405"])).toEqual([
      COVER_SCREW_OPTION,
      "405",
      "507",
    ]);
  });
});

describe("GRAFT_OPTIONS", () => {
  it("包含同期植骨、分期植骨、内提、外提", () => {
    expect([...GRAFT_OPTIONS]).toEqual([
      "同期植骨",
      "分期植骨",
      "内提",
      "外提",
    ]);
  });
});
