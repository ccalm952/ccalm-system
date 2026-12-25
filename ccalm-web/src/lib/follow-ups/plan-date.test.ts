import { describe, expect, it } from "vitest";

import {
  daysUntilPlanDate,
  parseFollowUpDays,
  planDateAfterDays,
} from "./plan-date";

describe("parseFollowUpDays", () => {
  it("接受 0 和正整数", () => {
    expect(parseFollowUpDays("0")).toBe(0);
    expect(parseFollowUpDays("7")).toBe(7);
  });

  it("拒绝空值和非法输入", () => {
    expect(parseFollowUpDays("")).toBeNull();
    expect(parseFollowUpDays("1.5")).toBeNull();
    expect(parseFollowUpDays("-1")).toBeNull();
    expect(parseFollowUpDays("三")).toBeNull();
  });
});

describe("planDateAfterDays", () => {
  it("从指定日期往后加天数", () => {
    expect(planDateAfterDays(0, "2026-12-25")).toBe("2026-12-25");
    expect(planDateAfterDays(7, "2026-12-25")).toBe("2027-01-01");
  });
});

describe("daysUntilPlanDate", () => {
  it("计算计划日期距今天数", () => {
    expect(daysUntilPlanDate("2026-12-28", "2026-12-25")).toBe(3);
    expect(daysUntilPlanDate("2026-12-25", "2026-12-25")).toBe(0);
    expect(daysUntilPlanDate("2026-12-20", "2026-12-25")).toBe(-5);
  });
});
