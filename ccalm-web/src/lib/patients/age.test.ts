import dayjs from "dayjs";
import { describe, expect, it } from "vitest";

import { ageFromBirthday, birthdayFromAge } from "./age";

const today = dayjs("2026-12-20");

describe("ageFromBirthday", () => {
  it("按周岁计算", () => {
    expect(ageFromBirthday("1996-01-01", today)).toBe(30);
    expect(ageFromBirthday("1996-12-21", today)).toBe(29);
  });

  it("无效生日返回空", () => {
    expect(ageFromBirthday("", today)).toBeNull();
  });
});

describe("birthdayFromAge", () => {
  it("回推到对应年份的 1 月 1 日", () => {
    expect(birthdayFromAge(30, today)).toBe("1996-01-01");
  });
});
