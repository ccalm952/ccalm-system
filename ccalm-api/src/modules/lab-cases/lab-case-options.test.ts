import { describe, expect, it } from "vitest";

import {
  daysSinceSent,
  isLabCaseKind,
  isLabCaseReturnPurpose,
  isLabCaseStatus,
  LAB_CASE_OPEN_STATUSES,
  LAB_CASE_RETURN_PURPOSE_STATUS,
  LAB_CASE_STATUS_LABELS,
} from "./lab-case-options";

describe("lab-case-options", () => {
  it("识别合法状态与类型", () => {
    expect(isLabCaseStatus("pending_send")).toBe(true);
    expect(isLabCaseStatus("pending_try_abutment")).toBe(true);
    expect(isLabCaseStatus("bogus")).toBe(false);
    expect(isLabCaseKind("removable")).toBe(true);
    expect(isLabCaseKind("bridge")).toBe(false);
    expect(isLabCaseReturnPurpose("try_coping")).toBe(true);
  });

  it("工作台开放状态含试戴，不含已戴入与取消", () => {
    expect(LAB_CASE_OPEN_STATUSES).toEqual([
      "pending_send",
      "in_lab",
      "pending_try_abutment",
      "pending_try_coping",
      "pending_seat",
    ]);
    expect(LAB_CASE_STATUS_LABELS.pending_try_abutment).toBe("待试基台");
    expect(LAB_CASE_STATUS_LABELS.pending_try_coping).toBe("待试内冠");
    expect(LAB_CASE_RETURN_PURPOSE_STATUS.seat).toBe("pending_seat");
  });

  it("送工天数按最近送工日计算", () => {
    expect(daysSinceSent(null, "2026-12-19")).toBeNull();
    expect(daysSinceSent("2026-12-19", "2026-12-19")).toBe(0);
    expect(daysSinceSent("2026-12-16", "2026-12-19")).toBe(3);
  });
});
