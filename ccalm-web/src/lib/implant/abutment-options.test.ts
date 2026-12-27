import { describe, expect, it } from "vitest";

import { abutmentOptions, COVER_SCREW_OPTION } from "./abutment-options";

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
