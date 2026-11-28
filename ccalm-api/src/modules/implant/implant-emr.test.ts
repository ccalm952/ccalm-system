import { describe, expect, it } from "vitest";

import {
  buildImplantAdvice,
  buildImplantTreatmentEntries,
  COVER_SCREW,
  formatImplantPhase2Remark,
  formatImplantTreatmentLine,
  implantEmrDoctor,
  implantEmrNurse,
  isImplantManagedRemark,
  matchPlanItemForImplant,
  normalizeImplantEmrTemplate,
} from "./implant-emr";

describe("formatImplantTreatmentLine", () => {
  it("全角逗号拼接各段", () => {
    expect(
      formatImplantTreatmentLine({
        toothNo: "14",
        implantBrand: "Osstem",
        implantModel: "4010",
        abutment: "507R",
        graft: "植骨",
      }),
    ).toBe("14，Osstem，4010，507R，植骨");
  });

  it("跳过空段，段内半角逗号改全角", () => {
    expect(
      formatImplantTreatmentLine({
        toothNo: "44",
        implantBrand: "Osstem",
        implantModel: "4010",
        graft: "",
      }),
    ).toBe("44，Osstem，4010");
    expect(
      formatImplantTreatmentLine({
        toothNo: "17",
        implantBrand: null,
        implantModel: "6006",
        graft: "内提+覆盖",
      }),
    ).toBe("17，6006，内提+覆盖");
    expect(
      formatImplantTreatmentLine({
        toothNo: "14",
        implantBrand: "Osstem",
        implantModel: "3508",
        graft: "测试,备注",
      }),
    ).toBe("14，Osstem，3508，测试，备注");
  });

  it("全空返回 null", () => {
    expect(
      formatImplantTreatmentLine({
        toothNo: "  ",
        implantBrand: null,
        implantModel: "",
        abutment: undefined,
        graft: undefined,
      }),
    ).toBeNull();
  });
});

describe("buildImplantTreatmentEntries", () => {
  it("无牙位号的行跳过", () => {
    expect(
      buildImplantTreatmentEntries(
        [
          {
            toothNo: "",
            implantBrand: "Osstem",
            implantModel: "4010",
            graft: "x",
          },
          {
            toothNo: "47",
            implantBrand: "Osstem",
            implantModel: "5008",
            abutment: "507R",
          },
        ],
        "stage1_healing",
      ),
    ).toEqual([
      {
        teeth: "47",
        text: "局麻下 47 种植一期，Osstem，5008，507R，缝合，术后片就位可。",
      },
    ]);
  });

  it("种植一期按 abutment/graft 原样写入", () => {
    expect(
      buildImplantTreatmentEntries(
        [
          {
            toothNo: "35",
            implantBrand: "Osstem",
            implantModel: "4008",
            abutment: "407R",
            graft: "同期植骨",
          },
        ],
        "stage1_healing",
      ),
    ).toEqual([
      {
        teeth: "35",
        text: "局麻下 35 种植一期，Osstem，4008，同期植骨，407R，缝合，术后片就位可。",
      },
    ]);
  });

  it("覆盖螺丝原样写入", () => {
    expect(
      buildImplantTreatmentEntries(
        [
          {
            toothNo: "12",
            implantBrand: "Osstem",
            implantModel: "3508",
            abutment: COVER_SCREW,
          },
        ],
        "stage1_healing",
      ),
    ).toEqual([
      {
        teeth: "12",
        text: "局麻下 12 种植一期，Osstem，3508，覆盖螺丝，缝合，术后片就位可。",
      },
    ]);
  });

  it("二期螺丝/基台文案", () => {
    expect(
      buildImplantTreatmentEntries(
        [
          {
            toothNo: "35",
            implantBrand: "Osstem",
            implantModel: "4008",
            abutment: "407R",
          },
        ],
        "stage2_healing",
      ),
    ).toEqual([
      {
        teeth: "35",
        text: "局麻下 35 种植二期：原植体 Osstem 4008，安装407R，软组织成形，缝合；拍片确认就位。",
      },
    ]);
  });
});

describe("buildImplantAdvice", () => {
  it("一期模板有拆线医嘱", () => {
    expect(buildImplantAdvice("stage1_healing")).toContain("7 天后拆线");
  });
});

describe("buildImplantTreatmentEntries multi-tooth", () => {
  it("多牙位去重且处置一行一牙", () => {
    const teeth = [
      {
        toothNo: "36",
        implantBrand: "Osstem",
        implantModel: "4508",
        abutment: "507R",
      },
      {
        toothNo: "37",
        implantBrand: "Osstem",
        implantModel: "5008",
        abutment: "507R",
      },
      {
        toothNo: "36",
        implantBrand: "Osstem",
        implantModel: "4508",
        abutment: "507R",
      },
    ];
    expect(buildImplantTreatmentEntries(teeth, "stage1_healing")).toEqual([
      {
        teeth: "36,37",
        text: "局麻下 36 种植一期，Osstem，4508，507R，缝合，术后片就位可。\n局麻下 37 种植一期，Osstem，5008，507R，缝合，术后片就位可。",
      },
    ]);
  });
});

describe("normalizeImplantEmrTemplate", () => {
  it("空值用默认，合法值保留", () => {
    expect(normalizeImplantEmrTemplate(null)).toBe("stage1_healing");
    expect(normalizeImplantEmrTemplate("stage2_healing")).toBe(
      "stage2_healing",
    );
  });
});

describe("matchPlanItemForImplant", () => {
  const plans = [
    { id: 51, teeth: "24,25,26,27", text: "种植" },
    { id: 53, teeth: "14,15,16,17", text: "种植+烤瓷" },
  ];

  it("按牙位重叠挂到对应计划组", () => {
    expect(matchPlanItemForImplant(["14", "15", "17"], plans)).toBe(53);
    expect(matchPlanItemForImplant(["24", "25"], plans)).toBe(51);
  });

  it("无重叠不挂", () => {
    expect(matchPlanItemForImplant(["36"], plans)).toBeNull();
    expect(matchPlanItemForImplant([], plans)).toBeNull();
  });
});

describe("formatImplantPhase2Remark", () => {
  it("数字月数写成 术后 N 个月复查", () => {
    expect(formatImplantPhase2Remark("5")).toBe("术后 5 个月复查");
    expect(formatImplantPhase2Remark(3)).toBe("术后 3 个月复查");
  });

  it("空或非数字为空串", () => {
    expect(formatImplantPhase2Remark("")).toBe("");
    expect(formatImplantPhase2Remark("五")).toBe("");
    expect(formatImplantPhase2Remark(null)).toBe("");
  });
});

describe("isImplantManagedRemark", () => {
  it("识别新旧种植病历备注", () => {
    expect(isImplantManagedRemark("从种植记录自动生成")).toBe(true);
    expect(isImplantManagedRemark("术后 5 个月复查")).toBe(true);
    expect(isImplantManagedRemark("5 个月后二期")).toBe(true);
    expect(isImplantManagedRemark("5个月后二期")).toBe(true);
    expect(isImplantManagedRemark("五个月二期")).toBe(true);
    expect(isImplantManagedRemark("3个月后二期")).toBe(true);
    expect(isImplantManagedRemark("总费用优惠后4500")).toBe(false);
  });
});

describe("implantEmrDoctor", () => {
  it("原样返回医生，空则空", () => {
    expect(implantEmrDoctor("胡芊芊")).toBe("胡芊芊");
    expect(implantEmrDoctor("  ")).toBe("");
    expect(implantEmrDoctor(null)).toBe("");
  });
});

describe("implantEmrNurse", () => {
  it("人员映射为配台", () => {
    expect(implantEmrNurse("卢，许")).toBe("卢、许");
    expect(implantEmrNurse("陈美珍，卢彤")).toBe("陈美珍、卢彤");
    expect(implantEmrNurse(null)).toBe("");
  });
});

describe("buildImplantAdvice phase2 months", () => {
  it("一期医嘱复查月数跟随二期输入", () => {
    expect(buildImplantAdvice("stage1_healing", "4")).toContain(
      "术后 4 个月复查",
    );
    expect(buildImplantAdvice("stage1_healing")).toContain("术后 5 个月复查");
  });
});
