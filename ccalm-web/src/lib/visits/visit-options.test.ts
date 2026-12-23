import { describe, expect, it } from "vitest";

import { visitTimeRange } from "./visit-options";

describe("visitTimeRange", () => {
  it("起止时间之间不加空格", () => {
    expect(visitTimeRange("12:15", "12:45")).toBe("12:15-12:45");
  });

  it("只有一端时间时原样显示", () => {
    expect(visitTimeRange("12:15", "")).toBe("12:15");
    expect(visitTimeRange("", "12:45")).toBe("12:45");
  });
});
