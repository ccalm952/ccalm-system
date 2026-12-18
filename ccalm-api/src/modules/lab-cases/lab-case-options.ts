export const LAB_CASE_KINDS = [
  "fixed",
  "removable",
  "implant_crown",
] as const;

export type LabCaseKind = (typeof LAB_CASE_KINDS)[number];

export const LAB_CASE_KIND_LABELS: Record<LabCaseKind, string> = {
  fixed: "固定修复",
  removable: "活动义齿",
  implant_crown: "种植冠",
};

export const LAB_CASE_STATUSES = [
  "pending_send",
  "in_lab",
  "pending_try_abutment",
  "pending_try_coping",
  "pending_seat",
  "seated",
  "cancelled",
] as const;

export type LabCaseStatus = (typeof LAB_CASE_STATUSES)[number];

export const LAB_CASE_STATUS_LABELS: Record<LabCaseStatus, string> = {
  pending_send: "待送工",
  in_lab: "制作中",
  pending_try_abutment: "待试基台",
  pending_try_coping: "待试内冠",
  pending_seat: "待戴入",
  seated: "已戴入",
  cancelled: "已取消",
};

/** 回件目的 → 状态 */
export const LAB_CASE_RETURN_PURPOSES = [
  "try_abutment",
  "try_coping",
  "seat",
] as const;

export type LabCaseReturnPurpose = (typeof LAB_CASE_RETURN_PURPOSES)[number];

export const LAB_CASE_RETURN_PURPOSE_LABELS: Record<
  LabCaseReturnPurpose,
  string
> = {
  try_abutment: "试基台",
  try_coping: "试内冠",
  seat: "待戴入",
};

export const LAB_CASE_RETURN_PURPOSE_STATUS: Record<
  LabCaseReturnPurpose,
  LabCaseStatus
> = {
  try_abutment: "pending_try_abutment",
  try_coping: "pending_try_coping",
  seat: "pending_seat",
};

/** 可返工的状态 */
export const LAB_CASE_REWORK_STATUSES: LabCaseStatus[] = [
  "pending_try_abutment",
  "pending_try_coping",
  "pending_seat",
];

/** 工作台待办：未闭环状态 */
export const LAB_CASE_OPEN_STATUSES: LabCaseStatus[] = [
  "pending_send",
  "in_lab",
  "pending_try_abutment",
  "pending_try_coping",
  "pending_seat",
];

export function isLabCaseStatus(v: string): v is LabCaseStatus {
  return (LAB_CASE_STATUSES as readonly string[]).includes(v);
}

export function isLabCaseKind(v: string): v is LabCaseKind {
  return (LAB_CASE_KINDS as readonly string[]).includes(v);
}

export function isLabCaseReturnPurpose(v: string): v is LabCaseReturnPurpose {
  return (LAB_CASE_RETURN_PURPOSES as readonly string[]).includes(v);
}

/** 送工天数：按最近一次送工日；未送工为 null */
export function daysSinceSent(
  sentAt: string | null | undefined,
  today: string,
): number | null {
  if (!sentAt) return null;
  const a = new Date(`${sentAt}T00:00:00`);
  const b = new Date(`${today}T00:00:00`);
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime())) return null;
  return Math.max(0, Math.round((b.getTime() - a.getTime()) / 86400000));
}
