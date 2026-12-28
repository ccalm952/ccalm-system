import { describe, expect, it } from "vitest";

import {
  cleanPlanItems,
  planLinesKeptOnSave,
  trimPlanLinesToGroup,
  unionPlanLineTeeth,
  cleanToothEntries,
  cleanTreatmentEntries,
  hasTreatment,
  isReturnRecordType,
  isTreatmentRequired,
  openCourseForRecords,
  returnPlanForCourse,
  returnTypeForFirst,
  MEDICAL_RECORD_FIELDS,
  medicalRecordFieldLabel,
  shouldInsertRelatedImages,
  planCourseStatus,
  planLineProgress,
  discountPercentFromAmount,
  planItemAmount,
  planLineAmount,
  planLineEffectiveUnitPrice,
  planLineHasDiscount,
} from "./record-types";

describe("planCourseStatus", () => {
  it("没有计划行时无治疗", () => {
    expect(planCourseStatus([])).toBe("none");
  });

  it("有一行未完成即待完成", () => {
    expect(
      planCourseStatus([{ doneDate: "2026-11-01" }, { doneDate: null }]),
    ).toBe("pending");
  });

  it("全部完成才完成", () => {
    expect(planCourseStatus([{ doneDate: "2026-11-01" }])).toBe("done");
  });
});

describe("planLineProgress", () => {
  it("按明细行计数，一组多行也分开算", () => {
    expect(
      planLineProgress([{ doneDate: null, lines: [{}, {}, {}, {}] }]),
    ).toEqual({ done: 0, total: 4 });
  });

  it("各行按自己的完成日期计数", () => {
    expect(
      planLineProgress([
        {
          doneDate: null,
          lines: [{ doneDate: "2026-11-01" }, { doneDate: null }],
        },
        { doneDate: null, lines: [{ doneDate: null }] },
      ]),
    ).toEqual({ done: 1, total: 3 });
  });

  it("没有明细时仍按组计 1", () => {
    expect(planLineProgress([{ doneDate: null, lines: [] }])).toEqual({
      done: 0,
      total: 1,
    });
  });
});

describe("record-types", () => {
  it("复诊只有处置、医嘱、备注", () => {
    expect(MEDICAL_RECORD_FIELDS.return).toEqual([
      "treatment",
      "advice",
      "remark",
    ]);
    expect(MEDICAL_RECORD_FIELDS.orthoFirst).toContain("chiefComplaint");
  });

  it("字段标签取 MEDICAL_RECORD_FIELD_LABELS", () => {
    expect(medicalRecordFieldLabel("presentIllness")).toBe("现病史");
    expect(medicalRecordFieldLabel("oralExam")).toBe("口腔检查");
  });

  it("相关影像插在检查字段后，普通复诊放最前", () => {
    expect(shouldInsertRelatedImages("first", "auxiliaryExam")).toBe(true);
    expect(shouldInsertRelatedImages("orthoFirst", "oralExam")).toBe(false);
    expect(shouldInsertRelatedImages("orthoReturn", "oralExam")).toBe(true);
    expect(shouldInsertRelatedImages("return", null)).toBe(true);
    expect(shouldInsertRelatedImages("return", "treatment")).toBe(false);
  });

  it("初诊可有处置字段但不强制", () => {
    expect(MEDICAL_RECORD_FIELDS.first).toContain("treatment");
    expect(MEDICAL_RECORD_FIELDS.first).toContain("treatmentPlan");
    expect(isTreatmentRequired("first")).toBe(false);
    expect(isTreatmentRequired("orthoFirst")).toBe(false);
    expect(isTreatmentRequired("return")).toBe(true);
    expect(isTreatmentRequired("orthoReturn")).toBe(true);
  });

  it("正畸初诊的写复诊生成正畸复诊", () => {
    expect(returnTypeForFirst("orthoFirst")).toBe("orthoReturn");
    expect(returnTypeForFirst("first")).toBe("return");
    expect(isReturnRecordType("orthoReturn")).toBe(true);
    expect(isReturnRecordType("return")).toBe(true);
  });

  it("处置至少一条有内容", () => {
    expect(hasTreatment([{ teeth: "11", text: " " }])).toBe(false);
    expect(hasTreatment([{ teeth: "", text: "拆线" }])).toBe(true);
  });

  it("清理空条目", () => {
    expect(
      cleanToothEntries([
        { teeth: " 36 ", text: " 充填 " },
        { teeth: "", text: "" },
      ]),
    ).toEqual([{ teeth: "36", text: "充填" }]);
  });

  it("清理处置时保留取模和戴入勾选", () => {
    expect(
      cleanTreatmentEntries([
        { teeth: " 36 ", text: " 备牙 ", labImpress: true, labSeated: true },
        { teeth: "", text: "" },
      ]),
    ).toEqual([
      {
        teeth: "36",
        text: "备牙",
        labImpress: true,
        labSeated: true,
      },
    ]);
  });

  it("清理计划组时保留 id 与明细，且最多一组", () => {
    expect(
      cleanPlanItems([
        {
          id: 5,
          teeth: " 17 ",
          text: "",
          lines: [
            {
              id: 9,
              feeItemId: 1,
              name: " 拔除 ",
              teeth: "",
              unitPrice: null,
            },
          ],
          doneDate: null,
        },
        {
          teeth: "",
          text: "",
          lines: [{ feeItemId: 2, name: "取模", teeth: "" }],
        },
        { id: 6, teeth: "", text: "", lines: [] },
      ]),
    ).toEqual([
      {
        id: 5,
        teeth: "17",
        lines: [
          {
            id: 9,
            feeItemId: 1,
            name: "拔除",
            teeth: "",
            unitPrice: null,
            quantity: null,
            discountPercent: null,
            remark: "",
          },
        ],
      },
    ]);
  });

  it("保存时不丢组外牙位明细，勾选下标按保留的行计算", () => {
    const group = {
      teeth: "17",
      text: "",
      lines: [
        {
          clientKey: "keep-a",
          feeItemId: 1,
          name: "拔除",
          teeth: "",
        },
        {
          clientKey: "outside",
          feeItemId: 2,
          name: "充填",
          teeth: "18",
        },
        { clientKey: "empty", feeItemId: null, name: " ", teeth: "" },
        {
          clientKey: "keep-b",
          feeItemId: 3,
          name: "根管",
          teeth: "17",
        },
      ],
    };
    expect(planLinesKeptOnSave(group).map((line) => line.clientKey)).toEqual([
      "keep-a",
      "outside",
      "keep-b",
    ]);
    expect(cleanPlanItems([group])[0].lines.map((line) => line.name)).toEqual([
      "拔除",
      "充填",
      "根管",
    ]);
  });

  it("明细牙位并集去重排序", () => {
    expect(
      unionPlanLineTeeth([
        { feeItemId: 1, name: "拔除", teeth: "17,16" },
        { feeItemId: 2, name: "充填", teeth: "16,26" },
        { feeItemId: 3, name: "洁牙", teeth: "" },
      ]),
    ).toBe("16,17,26");
  });

  it("改整组牙位时列出被裁掉牙位的明细", () => {
    const { lines, trimmed } = trimPlanLinesToGroup(
      [
        { feeItemId: 1, name: "拔除", teeth: "16,17" },
        { feeItemId: 2, name: "充填", teeth: "17" },
        { feeItemId: 3, name: "洁牙", teeth: "" },
        { feeItemId: 4, name: "根管", teeth: "16" },
      ],
      "16",
    );
    expect(lines.map((line) => line.teeth)).toEqual(["16", "", "", "16"]);
    expect(trimmed.map((line) => [line.name, line.teeth])).toEqual([
      ["拔除", "16"],
      ["充填", ""],
    ]);
  });

  it("数量只保留手填值，未填时留空", () => {
    expect(
      cleanPlanItems([
        {
          teeth: "17,18,26",
          text: "",
          lines: [
            {
              feeItemId: 1,
              name: "修复",
              teeth: "",
              unitPrice: 400,
              discountPercent: 66.67,
            },
            { feeItemId: 2, name: "洁牙", teeth: "", unitPrice: 300 },
            {
              feeItemId: 3,
              name: "治疗",
              teeth: "17",
              unitPrice: 300,
              quantity: 2,
            },
            { feeItemId: 4, name: "待报价", teeth: "", quantity: 5 },
          ],
        },
      ])[0].lines.map((i) => [i.quantity, i.discountPercent]),
    ).toEqual([
      [null, 66.67],
      [null, null],
      [2, null],
      [5, null],
    ]);
  });

  it("组报价金额 = 明细合计（缺数量按牙位颗数）", () => {
    expect(
      planItemAmount({
        teeth: "17,18",
        text: "",
        lines: [
          {
            feeItemId: 1,
            name: "修复",
            teeth: "",
            unitPrice: 400,
          },
        ],
      }),
    ).toBe(800);
    expect(
      planItemAmount({
        teeth: "17",
        text: "",
        lines: [
          {
            feeItemId: 1,
            name: "a",
            teeth: "",
            unitPrice: 100,
            quantity: 6,
          },
        ],
      }),
    ).toBe(600);
    expect(planItemAmount({ teeth: "17", text: "", lines: [] })).toBeNull();
    expect(discountPercentFromAmount(300, 1, 200)).toBeCloseTo(66.6666, 3);
    const discounted = {
      feeItemId: 1,
      name: "树脂充填",
      teeth: "",
      unitPrice: 300,
      quantity: 4,
      discountPercent: discountPercentFromAmount(300, 4, 500),
    };
    expect(planLineAmount(discounted, "11")).toBe(500);
    expect(planLineEffectiveUnitPrice(discounted, "11")).toBe(125);
    expect(planLineHasDiscount(discounted, "11")).toBe(true);
    expect(discountPercentFromAmount(300, 1, 300)).toBeNull();
  });
});

describe("openCourseForRecords", () => {
  const pendingPlan = [
    {
      id: 11,
      teeth: "46",
      text: "根管治疗",
      lines: [],
      doneDate: null,
    },
  ];

  it("没有未完成初诊时不写复诊", () => {
    expect(openCourseForRecords([])).toBeNull();
    expect(
      openCourseForRecords([
        {
          id: 1,
          type: "first",
          visitDate: "2026-12-01",
          visitTime: "09:00",
          doctor: "骆群鸿",
          treatmentPlan: [{ ...pendingPlan[0], doneDate: "2026-12-10" }],
        },
      ]),
    ).toBeNull();
  });

  it("挂到最近一次未完成初诊，并选未完成计划行", () => {
    const course = openCourseForRecords([
      {
        id: 2,
        type: "return",
        visitDate: "2026-12-20",
        visitTime: "10:00",
        doctor: "骆群鸿",
        treatmentPlan: [],
      },
      {
        id: 1,
        type: "first",
        visitDate: "2026-12-01",
        visitTime: "09:00",
        doctor: "骆群鸿",
        treatmentPlan: pendingPlan,
      },
    ]);
    expect(returnPlanForCourse(course!)).toEqual({
      items: pendingPlan,
      startItemId: 11,
      doctor: "骆群鸿",
      returnType: "return",
    });
  });

  it("正畸初诊对应正畸复诊", () => {
    expect(
      returnPlanForCourse({
        id: 3,
        type: "orthoFirst",
        visitDate: "2026-12-02",
        visitTime: "11:00",
        doctor: "吴介尘",
        treatmentPlan: pendingPlan,
      }).returnType,
    ).toBe("orthoReturn");
  });

  it("正畸就诊只找正畸初诊", () => {
    const normal = {
      id: 1,
      type: "first" as const,
      visitDate: "2026-12-10",
      visitTime: "09:00",
      doctor: "骆群鸿",
      treatmentPlan: pendingPlan,
    };
    const ortho = {
      ...normal,
      id: 2,
      type: "orthoFirst" as const,
      visitDate: "2026-12-01",
    };
    expect(openCourseForRecords([normal, ortho])?.id).toBe(1);
    expect(openCourseForRecords([normal, ortho], true)?.id).toBe(2);
    expect(openCourseForRecords([normal], true)).toBeNull();
  });

  it("普通就诊不挂到更近的正畸初诊", () => {
    const normal = {
      id: 1,
      type: "first" as const,
      visitDate: "2026-12-01",
      visitTime: "09:00",
      doctor: "骆群鸿",
      treatmentPlan: pendingPlan,
    };
    const ortho = {
      ...normal,
      id: 2,
      type: "orthoFirst" as const,
      visitDate: "2026-12-10",
    };
    expect(openCourseForRecords([normal, ortho])?.id).toBe(1);
    expect(openCourseForRecords([ortho])).toBeNull();
    expect(openCourseForRecords([normal, ortho], true)?.id).toBe(2);
  });
});
