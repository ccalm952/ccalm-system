import type { LabCaseKind, LabCaseStatus } from "./options";

export type LabCase = {
  id: number;
  patientId: number;
  name: string;
  phone: string;
  chartNo: string;
  impressRecordId: number | null;
  impressVisitId: number | null;
  teeth: string;
  kind: LabCaseKind;
  kindLabel: string;
  status: LabCaseStatus;
  statusLabel: string;
  impressedAt: string;
  sentAt: string | null;
  daysSinceSent: number | null;
  returnedAt: string | null;
  seatedAt: string | null;
  labName: string;
  labOrderNo: string;
  expectedReturnDate: string | null;
  doctor: string;
  note: string;
};
