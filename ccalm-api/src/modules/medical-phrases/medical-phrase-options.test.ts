import { describe, expect, it } from "vitest";

import {
  isMedicalPhraseField,
  normalizeMedicalPhraseGroups,
  parseMedicalPhraseGroups,
} from "./medical-phrase-options";

describe("medical phrase options", () => {
  it("只接受病历字段", () => {
    expect(isMedicalPhraseField("oralExam")).toBe(true);
    expect(isMedicalPhraseField("unknown")).toBe(false);
  });

  it("清理空词条并合并同名分组", () => {
    expect(
      normalizeMedicalPhraseGroups([
        { label: " 常规检查 ", phrases: ["探", " 叩 ", "", "探"] },
        { label: "常规检查", phrases: ["松动", "叩"] },
        { label: "", phrases: ["无效"] },
        { label: "空分组", phrases: [" "] },
      ]),
    ).toEqual([{ label: "常规检查", phrases: ["探", "叩", "松动"] }]);
  });

  it("读取历史 JSON 时忽略结构不合法的内容", () => {
    expect(parseMedicalPhraseGroups({ bad: true })).toEqual([]);
    expect(
      parseMedicalPhraseGroups([
        null,
        { label: 1, phrases: ["a"] },
        { label: "检查", phrases: ["探", 2] },
      ]),
    ).toEqual([{ label: "检查", phrases: ["探"] }]);
  });
});
