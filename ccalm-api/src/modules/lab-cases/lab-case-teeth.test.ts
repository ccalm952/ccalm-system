import { describe, expect, it } from "vitest";

import { labCaseTeethMatch } from "./lab-case-teeth";

describe("labCaseTeethMatch", () => {
  it("同牙位匹配（含顺序无关）", () => {
    expect(labCaseTeethMatch("22", "22")).toBe(true);
    expect(labCaseTeethMatch("23,22", "22,23")).toBe(true);
  });

  it("不同牙位不匹配", () => {
    expect(labCaseTeethMatch("22", "12")).toBe(false);
    expect(labCaseTeethMatch("22", "22,23")).toBe(false);
  });

  it("空牙位只匹配空牙位", () => {
    expect(labCaseTeethMatch("", "")).toBe(true);
    expect(labCaseTeethMatch("22", "")).toBe(false);
    expect(labCaseTeethMatch("", "22")).toBe(false);
  });
});
