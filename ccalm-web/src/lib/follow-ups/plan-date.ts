import dayjs from "dayjs";

export function todayFollowUpDate(now = dayjs()): string {
  return now.format("YYYY-MM-DD");
}

export function parseFollowUpDays(raw: string): number | null {
  const text = raw.trim();
  if (!/^\d+$/.test(text)) return null;
  const days = Number(text);
  return Number.isInteger(days) && days >= 0 ? days : null;
}

export function planDateAfterDays(
  days: number,
  from = todayFollowUpDate(),
): string {
  return dayjs(from).add(days, "day").format("YYYY-MM-DD");
}

export function daysUntilPlanDate(
  planDate: string,
  from = todayFollowUpDate(),
): number | null {
  if (!planDate) return null;
  const days = dayjs(planDate).diff(dayjs(from), "day");
  return Number.isFinite(days) ? days : null;
}
