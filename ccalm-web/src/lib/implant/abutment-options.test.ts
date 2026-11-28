import { describe, expect, it } from "vitest";

import {
  abutmentOptionsForImplant,
  COVER_SCREW_OPTION,
} from "./abutment-options";

describe("abutmentOptionsForImplant", () => {
  it("首项为覆盖螺丝，其后按植体直径给出螺丝/基台候选", () => {
    const options = abutmentOptionsForImplant("Osstem", "4008");
    expect(options[0]).toBe(COVER_SCREW_OPTION);
    expect(options).toContain("407R");
    expect(abutmentOptionsForImplant("Osstem", "4508")).toContain("507R");
  });
});
