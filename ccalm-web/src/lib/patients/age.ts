import dayjs from "dayjs";

export function ageFromBirthday(
  birthday: string,
  today = dayjs(),
): number | null {
  const birth = dayjs(birthday);
  if (!birthday || !birth.isValid()) return null;
  const age = today.diff(birth, "year");
  return Number.isFinite(age) && age >= 0 ? age : null;
}

/** 只知道年龄时，生日按当年 1 月 1 日回推 */
export function birthdayFromAge(age: number, today = dayjs()): string {
  return `${today.year() - age}-01-01`;
}
