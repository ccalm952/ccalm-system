import { describe, expect, it } from "vitest";

import {
  filterFollowUpRows,
  followUpDateRange,
  followUpDoctors,
  sortFollowUpRows,
} from "./list-filter";
import type { FollowUp } from "./types";

function row(partial: Partial<FollowUp> & Pick<FollowUp, "id">): FollowUp {
  return {
    patientId: 1,
    name: "张三",
    phone: "13800000000",
    chartNo: "1001",
    type: "postop",
    planDate: "2027-01-10",
    content: "种植二期",
    doctor: "骆群鸿",
    status: "pending",
    result: "",
    satisfaction: "",
    completedAt: null,
    due: false,
    ...partial,
  };
}

describe("followUpDateRange", () => {
  it("全部日期不限制区间", () => {
    expect(followUpDateRange("all", "2027-01-01", "", "")).toBeNull();
  });

  it("今天就是当天", () => {
    expect(followUpDateRange("today", "2027-01-01", "", "")).toEqual({
      from: "2027-01-01",
      to: "2027-01-01",
    });
  });

  it("本周从周一开始", () => {
    expect(followUpDateRange("week", "2027-01-01", "", "")).toEqual({
      from: "2026-12-28",
      to: "2027-01-03",
    });
  });

  it("本月覆盖整月", () => {
    expect(followUpDateRange("month", "2027-01-15", "", "")).toEqual({
      from: "2027-01-01",
      to: "2027-01-31",
    });
  });

  it("自定义可只填一端", () => {
    expect(followUpDateRange("custom", "2027-01-01", "2027-02-01", "")).toEqual(
      {
        from: "2027-02-01",
        to: "",
      },
    );
  });
});

describe("filterFollowUpRows", () => {
  const rows = [
    row({ id: 1, name: "李婉瑜", chartNo: "260715", planDate: "2027-05-30" }),
    row({
      id: 2,
      name: "曾锦治",
      phone: "15259494778",
      chartNo: "260510",
      doctor: "许桦婧",
      planDate: "2027-01-04",
    }),
  ];

  it("按姓名病历号手机筛选", () => {
    expect(
      filterFollowUpRows(rows, {
        q: "260715",
        doctor: "",
        from: "",
        to: "",
      }).map((item) => item.id),
    ).toEqual([1]);
  });

  it("按随访人员和日期筛选", () => {
    expect(
      filterFollowUpRows(rows, {
        q: "",
        doctor: "许桦婧",
        from: "2027-01-01",
        to: "2027-01-31",
      }).map((item) => item.id),
    ).toEqual([2]);
  });
});

describe("sortFollowUpRows", () => {
  it("按计划日期从近到远", () => {
    expect(
      sortFollowUpRows([
        row({ id: 2, planDate: "2027-05-30" }),
        row({ id: 1, planDate: "2027-01-04" }),
      ]).map((item) => item.id),
    ).toEqual([1, 2]);
  });
});

describe("followUpDoctors", () => {
  it("去重并去掉空姓名", () => {
    expect(
      followUpDoctors([
        row({ id: 1, doctor: "骆群鸿" }),
        row({ id: 2, doctor: "  " }),
        row({ id: 3, doctor: "骆群鸿" }),
        row({ id: 4, doctor: "胡芊芊" }),
      ]),
    ).toEqual(["胡芊芊", "骆群鸿"]);
  });
});
