import { describe, expect, it } from "vitest";

import {
  latestVisitDate,
  normalizeTags,
  parsePatientGroup,
  patientGroupWhere,
  sortPatientsByLastVisit,
} from "./patient-groups";

describe("patientGroupWhere", () => {
  it("重复患者分组按重名姓名筛选", () => {
    expect(patientGroupWhere("duplicate", ["曾锦治", "柯金棍"])).toEqual({
      name: { in: ["曾锦治", "柯金棍"] },
    });
  });

  it("全部患者不附加条件", () => {
    expect(patientGroupWhere("all")).toEqual({});
  });
});

describe("parsePatientGroup", () => {
  it("识别已知分组", () => {
    expect(parsePatientGroup("duplicate")).toBe("duplicate");
    expect(parsePatientGroup("followUpDue")).toBe("followUpDue");
    expect(parsePatientGroup("orthoFollowUpDue")).toBe("orthoFollowUpDue");
    expect(parsePatientGroup("pendingTreatment")).toBe("pendingTreatment");
    expect(parsePatientGroup("pendingRecord")).toBe("pendingRecord");
  });

  it("未知或为空时回到全部", () => {
    expect(parsePatientGroup(undefined)).toBe("all");
    expect(parsePatientGroup("implant")).toBe("all");
    expect(parsePatientGroup("xxx")).toBe("all");
  });
});

describe("latestVisitDate", () => {
  it("取最近的日期，忽略空值", () => {
    expect(latestVisitDate(["2026-01-02", null, "2026-03-01", ""])).toBe(
      "2026-03-01",
    );
  });

  it("全为空时返回 null", () => {
    expect(latestVisitDate([null, undefined])).toBeNull();
  });
});

describe("sortPatientsByLastVisit", () => {
  it("最近就诊日期倒序，空值排最后，同日按创建时间、id 倒序", () => {
    const rows = sortPatientsByLastVisit([
      {
        id: 1,
        createdAt: new Date("2026-01-01"),
        lastVisitDate: "2026-01-10",
      },
      {
        id: 2,
        createdAt: new Date("2026-01-03"),
        lastVisitDate: null,
      },
      {
        id: 3,
        createdAt: new Date("2026-01-02"),
        lastVisitDate: "2026-02-01",
      },
      {
        id: 4,
        createdAt: new Date("2026-01-04"),
        lastVisitDate: "2026-01-10",
      },
    ]);
    expect(rows.map((row) => row.id)).toEqual([3, 4, 1, 2]);
  });
});

describe("normalizeTags", () => {
  it("去空格、去空、去重", () => {
    expect(normalizeTags([" 正畸 ", "", "拔牙", "正畸"])).toEqual([
      "正畸",
      "拔牙",
    ]);
  });
});
