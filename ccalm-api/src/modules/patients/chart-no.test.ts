import dayjs from "dayjs";
import { describe, expect, it } from "vitest";

import { nextChartNo } from "./chart-no";

const dec = dayjs("2026-12-20");

describe("nextChartNo", () => {
  it("本月还没有号时从 01 起", () => {
    expect(nextChartNo([], dec)).toBe("261201");
  });

  it("取本月已有最大序号加一", () => {
    expect(nextChartNo(["261201", "261118", "261203"], dec)).toBe("261204");
  });

  it("跳过已被占用的号", () => {
    expect(nextChartNo(["261201", "261202"], dec)).toBe("261203");
  });
});
