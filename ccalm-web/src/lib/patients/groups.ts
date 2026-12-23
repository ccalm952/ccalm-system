export type PatientGroup =
  | "all"
  | "followUpDue"
  | "orthoFollowUpDue"
  | "pendingTreatment"
  | "pendingRecord"
  | "duplicate";

export type PatientFilter = { group: PatientGroup; tag: string | null };

export const PATIENT_AUTO_GROUPS: { value: PatientGroup; label: string }[] = [
  { value: "followUpDue", label: "待随访" },
  { value: "orthoFollowUpDue", label: "正畸待随访" },
  { value: "pendingTreatment", label: "待完成治疗" },
  { value: "pendingRecord", label: "待写病历" },
  { value: "duplicate", label: "重复患者" },
];

export function patientListQuery(filter: PatientFilter): string {
  if (filter.tag) return `tag=${encodeURIComponent(filter.tag)}`;
  if (filter.group === "all") return "";
  return `group=${filter.group}`;
}
