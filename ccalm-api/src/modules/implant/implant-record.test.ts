import { describe, expect, it } from "vitest";

import {
  applyImplantToRecord,
  type ImplantSnapshot,
  removeImplantFromRecord,
} from "./implant-record";

const previous: ImplantSnapshot = {
  text: "局麻下36种植一期，覆盖螺丝",
  advice: "术后3个月复查",
  remark: "术后3个月复查",
  doctor: "甲",
  nurse: "乙",
  planItemId: null,
};

const untouched = {
  treatment: [{ teeth: "36", text: previous.text, implant: true }],
  advice: previous.advice,
  remark: previous.remark,
  doctor: previous.doctor,
  nurse: previous.nurse,
};

const next = {
  entry: { teeth: "36,37", text: "局麻下36种植一期，507" },
  advice: "术后5个月复查",
  remark: "术后5个月复查",
  doctor: "丙",
  nurse: "丁",
};

describe("applyImplantToRecord", () => {
  it("医生没改过的内容跟随种植记录", () => {
    expect(applyImplantToRecord(untouched, previous, next)).toEqual({
      treatment: [{ ...next.entry, implant: true }],
      advice: next.advice,
      remark: next.remark,
      doctor: next.doctor,
      nurse: next.nurse,
    });
  });

  it("保留医生补写的处置行和改过的字段", () => {
    const result = applyImplantToRecord(
      {
        ...untouched,
        treatment: [
          { teeth: "11", text: "充填" },
          {
            teeth: "36",
            text: `${previous.text}\n另植骨 0.25g`,
            implant: true,
            labImpress: true,
          },
        ],
        advice: "医生改写的医嘱",
      },
      previous,
      next,
    );
    expect(result.treatment).toEqual([
      { teeth: "11", text: "充填" },
      {
        teeth: "36,37",
        text: `${next.entry.text}\n另植骨 0.25g`,
        implant: true,
        labImpress: true,
      },
    ]);
    expect(result.advice).toBe("医生改写的医嘱");
    expect(result.remark).toBe(next.remark);
  });

  it("种植行被删掉时追加，不动其他行", () => {
    const result = applyImplantToRecord(
      { ...untouched, treatment: [{ teeth: "11", text: "充填" }] },
      previous,
      next,
    );
    expect(result.treatment).toEqual([
      { teeth: "11", text: "充填" },
      { ...next.entry, implant: true },
    ]);
  });
});

describe("removeImplantFromRecord", () => {
  it("没补写过则全部清空", () => {
    expect(removeImplantFromRecord(untouched, previous)).toEqual({
      treatment: [],
      advice: "",
      remark: "",
    });
  });

  it("只留医生写的内容", () => {
    expect(
      removeImplantFromRecord(
        {
          ...untouched,
          treatment: [
            {
              teeth: "36",
              text: `${previous.text}\n另植骨 0.25g`,
              implant: true,
            },
            { teeth: "11", text: "充填" },
          ],
          remark: "医生备注",
        },
        previous,
      ),
    ).toEqual({
      treatment: [
        { teeth: "36", text: "另植骨 0.25g" },
        { teeth: "11", text: "充填" },
      ],
      advice: "",
      remark: "医生备注",
    });
  });
});
