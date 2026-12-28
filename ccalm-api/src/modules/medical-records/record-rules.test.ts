import { describe, expect, it } from "vitest";

import {
  hasTreatment,
  isReturnRecordType,
  isTreatmentRequired,
  returnTypeForFirst,
  MEDICAL_RECORD_FIELDS,
  normalizePlanItems,
  normalizeIds,
  normalizeTeethFdiString,
  normalizeToothEntries,
  normalizeTreatmentEntries,
  pickRecordContent,
  clearLabImpress,
  planCourseStatus,
  planLineProgress,
  planGroupLabel,
  planItemDoneDate,
  toFullWidthComma,
} from "./record-rules";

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

describe("normalizePlanItems", () => {
  it("保留组 id，明细进 lines，丢掉空组", () => {
    expect(
      normalizePlanItems([
        {
          id: 5,
          teeth: " 17,18 ",
          lines: [
            {
              id: 9,
              feeItemId: 3,
              name: " 残根拔除 ",
              teeth: "17",
              unitPrice: null,
            },
          ],
        },
        {
          teeth: "",
          lines: [{ feeItemId: 1, name: "取模", teeth: "" }],
        },
        { id: "x", teeth: "", lines: [] },
      ]),
    ).toEqual([
      {
        id: 5,
        teeth: "17,18",
        lines: [
          {
            id: 9,
            feeItemId: 3,
            name: "残根拔除",
            teeth: "17",
            unitPrice: null,
            quantity: null,
            discountPercent: null,
            remark: "",
          },
        ],
      },
      {
        id: null,
        teeth: "",
        lines: [
          {
            id: null,
            feeItemId: 1,
            name: "取模",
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

  it("未填数量时保持为空，按牙位颗数计算", () => {
    expect(
      normalizePlanItems([
        {
          teeth: "17,18,26",
          lines: [
            {
              feeItemId: 1,
              name: "修复",
              teeth: "",
              unitPrice: 400,
            },
            {
              feeItemId: 2,
              name: "拔除",
              teeth: "17",
              unitPrice: 300,
            },
          ],
        },
      ])[0].lines.map((l) => l.quantity),
    ).toEqual([null, null]);
  });

  it("保留合法报价，去掉负价和无效折扣，组外牙位明细交给保存校验", () => {
    expect(
      normalizePlanItems([
        {
          teeth: "17",
          lines: [
            {
              feeItemId: 2,
              name: "修复",
              teeth: "17",
              unitPrice: 400,
              quantity: 30,
              discountPercent: 66.67,
            },
            {
              feeItemId: 4,
              name: "拔除",
              teeth: "18",
              unitPrice: -1,
              quantity: 1,
            },
            {
              feeItemId: 5,
              name: "无效折扣",
              teeth: "17",
              unitPrice: 100,
              quantity: 1,
              discountPercent: 120,
            },
          ],
        },
      ]),
    ).toEqual([
      {
        id: null,
        teeth: "17",
        lines: [
          {
            id: null,
            feeItemId: 2,
            name: "修复",
            teeth: "17",
            unitPrice: 400,
            quantity: 30,
            discountPercent: 66.67,
            remark: "",
          },
          {
            id: null,
            feeItemId: 4,
            name: "拔除",
            teeth: "18",
            unitPrice: null,
            quantity: 1,
            discountPercent: null,
            remark: "",
          },
          {
            id: null,
            feeItemId: 5,
            name: "无效折扣",
            teeth: "17",
            unitPrice: 100,
            quantity: 1,
            discountPercent: null,
            remark: "",
          },
        ],
      },
    ]);
  });
});

describe("planGroupLabel", () => {
  it("顿号拼接明细名", () => {
    expect(planGroupLabel([{ name: "种植" }, { name: "骨粉" }])).toBe(
      "种植，骨粉",
    );
  });
});

describe("planItemDoneDate", () => {
  it("没有复诊勾完成时未完成", () => {
    expect(
      planItemDoneDate([{ visitDate: "2026-11-01", completes: false }]),
    ).toBeNull();
  });

  it("取勾了完成的复诊里最晚的日期", () => {
    expect(
      planItemDoneDate([
        { visitDate: "2026-11-20", completes: true },
        { visitDate: "2026-11-01", completes: false },
        { visitDate: "2026-11-10", completes: true },
      ]),
    ).toBe("2026-11-20");
  });
});

describe("normalizeIds", () => {
  it("去掉重复 id 并排序", () => {
    expect(normalizeIds([6, 5, 6, 2])).toEqual([2, 5, 6]);
  });
});

describe("toFullWidthComma", () => {
  it("半角逗号改全角", () => {
    expect(toFullWidthComma("A,B,C")).toBe("A，B，C");
    expect(toFullWidthComma("无逗号")).toBe("无逗号");
  });
});

describe("normalizeTeethFdiString", () => {
  it("半角逗号分隔的 FDI 去重排序", () => {
    expect(normalizeTeethFdiString(" 17,14,15 ")).toBe("14,15,17");
    expect(normalizeTeethFdiString("11,21")).toBe("11,21");
  });

  it("非纯 FDI 当自由文本（含旧空格串，不自动改）", () => {
    expect(normalizeTeethFdiString("全口")).toBe("全口");
    expect(normalizeTeethFdiString("14 15")).toBe("14 15");
  });
});

describe("normalizeToothEntries", () => {
  it("去空白并丢掉牙位和内容都为空的条目；牙位统一逗号、正文半角逗号改全角", () => {
    expect(
      normalizeToothEntries([
        { teeth: " 11,21 ", text: " 拔除,备注 " },
        { teeth: "", text: "  " },
        { text: "口扫" },
        "bad",
      ]),
    ).toEqual([
      { teeth: "11,21", text: "拔除，备注" },
      { teeth: "", text: "口扫" },
    ]);
  });

  it("非数组返回空数组", () => {
    expect(normalizeToothEntries(null)).toEqual([]);
  });
});

describe("normalizeTreatmentEntries", () => {
  it("保留取模和戴入勾选，其它额外字段丢掉", () => {
    expect(
      normalizeTreatmentEntries([
        {
          teeth: " 36 ",
          text: " 取模 ",
          labImpress: true,
          labSeated: true,
          extra: 1,
        },
        { teeth: "11", text: "充填", labImpress: false },
      ]),
    ).toEqual([
      { teeth: "36", text: "取模", labImpress: true, labSeated: true },
      { teeth: "11", text: "充填" },
    ]);
  });
});

describe("clearLabImpress", () => {
  it("只去掉对应加工件的取模勾选", () => {
    expect(
      clearLabImpress(
        [
          {
            teeth: "36",
            text: "备牙",
            labImpress: true,
            labImpressId: 3,
            labSeated: true,
            labSeatId: 8,
          },
          { teeth: "36", text: "取模", labImpress: true, labImpressId: 4 },
        ],
        3,
      ),
    ).toEqual([
      { teeth: "36", text: "备牙", labSeated: true, labSeatId: 8 },
      { teeth: "36", text: "取模", labImpress: true, labImpressId: 4 },
    ]);
  });
});

describe("hasTreatment", () => {
  it("至少一条有内容才算填了处置", () => {
    expect(hasTreatment([{ teeth: "11", text: "" }])).toBe(false);
    expect(hasTreatment([{ teeth: "", text: "种植拆线" }])).toBe(true);
  });
});

describe("isTreatmentRequired", () => {
  it("仅复诊 / 正畸复诊必填", () => {
    expect(isTreatmentRequired("first")).toBe(false);
    expect(isTreatmentRequired("orthoFirst")).toBe(false);
    expect(isTreatmentRequired("return")).toBe(true);
    expect(isTreatmentRequired("orthoReturn")).toBe(true);
  });
});

describe("isReturnRecordType", () => {
  it("复诊和正畸复诊可挂计划", () => {
    expect(isReturnRecordType("return")).toBe(true);
    expect(isReturnRecordType("orthoReturn")).toBe(true);
    expect(isReturnRecordType("first")).toBe(false);
    expect(isReturnRecordType("orthoFirst")).toBe(false);
  });
});

describe("returnTypeForFirst", () => {
  it("复诊类型跟随所属初诊", () => {
    expect(returnTypeForFirst("orthoFirst")).toBe("orthoReturn");
    expect(returnTypeForFirst("first")).toBe("return");
  });
});

describe("pickRecordContent", () => {
  const raw = {
    chiefComplaint: " 牙痛 ",
    presentIllness: "a,b",
    pastHistory: "x",
    oralExam: [{ teeth: "11", text: "龋" }],
    auxiliaryExam: "片",
    diagnosis: [{ teeth: "", text: "深龋" }],
    treatment: [{ teeth: "11", text: "充填" }],
    advice: "复诊",
    remark: "ok",
  };

  it("复诊只保留处置医嘱备注", () => {
    expect(pickRecordContent("return", raw)).toEqual({
      chiefComplaint: "",
      presentIllness: "",
      pastHistory: "",
      oralExam: [],
      auxiliaryExam: "",
      diagnosis: [],
      treatment: [{ teeth: "11", text: "充填" }],
      advice: "复诊",
      remark: "ok",
    });
  });

  it("初诊保留全套并改全角逗号", () => {
    const content = pickRecordContent("first", raw);
    expect(content.chiefComplaint).toBe("牙痛");
    expect(content.presentIllness).toBe("a，b");
    expect(MEDICAL_RECORD_FIELDS.first).toContain("treatmentPlan");
  });
});
