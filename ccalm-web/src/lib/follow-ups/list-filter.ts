import dayjs from "dayjs";

import type { FollowUp } from "./types";

export type FollowUpDatePreset = "all" | "today" | "week" | "month" | "custom";

export const FOLLOW_UP_DATE_PRESET_OPTIONS: {
  value: FollowUpDatePreset;
  label: string;
}[] = [
  { value: "all", label: "全部日期" },
  { value: "today", label: "今天" },
  { value: "week", label: "本周" },
  { value: "month", label: "本月" },
  { value: "custom", label: "自定义" },
];

export type FollowUpListStatus = "pending" | "done" | "cancelled" | "all";

export const FOLLOW_UP_LIST_STATUS_OPTIONS: {
  value: FollowUpListStatus;
  label: string;
}[] = [
  { value: "pending", label: "待随访" },
  { value: "done", label: "已随访" },
  { value: "cancelled", label: "已取消" },
  { value: "all", label: "全部" },
];

function mondayOfWeek(today: string): string {
  const date = dayjs(today);
  const weekday = date.day();
  const offset = weekday === 0 ? -6 : 1 - weekday;
  return date.add(offset, "day").format("YYYY-MM-DD");
}

export function followUpDateRange(
  preset: FollowUpDatePreset,
  today: string,
  customFrom: string,
  customTo: string,
): { from: string; to: string } | null {
  if (preset === "all") return null;
  if (preset === "today") return { from: today, to: today };
  if (preset === "week") {
    const from = mondayOfWeek(today);
    return { from, to: dayjs(from).add(6, "day").format("YYYY-MM-DD") };
  }
  if (preset === "month") {
    const from = dayjs(today).startOf("month").format("YYYY-MM-DD");
    return { from, to: dayjs(today).endOf("month").format("YYYY-MM-DD") };
  }
  const from = customFrom.trim();
  const to = customTo.trim();
  if (!from && !to) return null;
  return { from, to };
}

export function followUpDoctors(rows: FollowUp[]): string[] {
  return [
    ...new Set(rows.map((row) => row.doctor.trim()).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b, "zh-CN"));
}

export function filterFollowUpRows(
  rows: FollowUp[],
  params: {
    q: string;
    doctor: string;
    from: string;
    to: string;
  },
): FollowUp[] {
  const q = params.q.trim().toLowerCase();
  const doctor = params.doctor.trim();
  const from = params.from.trim();
  const to = params.to.trim();
  return rows.filter((row) => {
    if (doctor && row.doctor !== doctor) return false;
    if (from && row.planDate < from) return false;
    if (to && row.planDate > to) return false;
    if (!q) return true;
    return [row.name, row.phone, row.chartNo].some((value) =>
      value.toLowerCase().includes(q),
    );
  });
}

export function sortFollowUpRows(rows: FollowUp[]): FollowUp[] {
  return [...rows].sort((a, b) => {
    if (a.planDate !== b.planDate) return a.planDate.localeCompare(b.planDate);
    return a.id - b.id;
  });
}
