import { describe, expect, it } from "vitest";

import {
  buildImplantAdvice,
  buildImplantTreatmentEntries,
  COVER_SCREW,
  formatImplantPhase2Remark,
} from "./emr-templates";

describe("implant emr templates", () => {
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
    expect(buildImplantAdvice("stage1_healing")).toContain("7 天后拆线");
    expect(buildImplantAdvice("stage1_healing", "6")).toContain(
      "术后 6 个月复查",
    );
    expect(formatImplantPhase2Remark(5)).toBe("术后 5 个月复查");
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
});
