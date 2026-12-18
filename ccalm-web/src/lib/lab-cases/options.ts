export type LabCaseKind = "fixed" | "removable" | "implant_crown";

export const LAB_CASE_KIND_OPTIONS: {
  value: LabCaseKind;
  label: string;
}[] = [
  { value: "fixed", label: "固定修复" },
  { value: "removable", label: "活动义齿" },
  { value: "implant_crown", label: "种植冠" },
];

export function labCaseKindLabel(kind: string): string {
  return LAB_CASE_KIND_OPTIONS.find((o) => o.value === kind)?.label ?? kind;
}

export type LabCaseStatus =
  | "pending_send"
  | "in_lab"
  | "pending_try_abutment"
  | "pending_try_coping"
  | "pending_seat"
  | "seated"
  | "cancelled";

export const LAB_CASE_STATUS_OPTIONS: {
  value: LabCaseStatus;
  label: string;
}[] = [
  { value: "pending_send", label: "待送工" },
  { value: "in_lab", label: "制作中" },
  { value: "pending_try_abutment", label: "待试基台" },
  { value: "pending_try_coping", label: "待试内冠" },
  { value: "pending_seat", label: "待戴入" },
  { value: "seated", label: "已戴入" },
  { value: "cancelled", label: "已取消" },
];

export const LAB_CASE_OPEN_STATUSES: LabCaseStatus[] = [
  "pending_send",
  "in_lab",
  "pending_try_abutment",
  "pending_try_coping",
  "pending_seat",
];

export type LabCaseReturnPurpose = "try_abutment" | "try_coping" | "seat";

export const LAB_CASE_RETURN_PURPOSE_OPTIONS: {
  value: LabCaseReturnPurpose;
  label: string;
}[] = [
  { value: "try_abutment", label: "试基台" },
  { value: "try_coping", label: "试内冠" },
  { value: "seat", label: "待戴入" },
];

export function labCaseStatusLabel(status: string): string {
  return (
    LAB_CASE_STATUS_OPTIONS.find((o) => o.value === status)?.label ?? status
  );
}

export function formatDaysSinceSent(days: number | null | undefined): string {
  if (days == null) return "";
  return `${days} 天`;
}
