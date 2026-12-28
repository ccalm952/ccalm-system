import type { ChargeState } from "@/lib/charges/charge-calc";
import type {
  MedicalRecordType,
  PlanItem,
  ToothEntry,
  TreatmentEntry,
} from "@/lib/medical-records/record-types";
import type { OrthodonticsCategory } from "@/lib/orthodontics/categories";
import type { VisitKind, VisitStatus } from "@/lib/visits/visit-options";
import type { PatientImage } from "@/lib/patient-images/categories";
import type { PatientFormValue } from "./patient-form-dialog";

export type PatientDetail = PatientFormValue & {
  id: number;
  age: number | null;
  createdAt: string;
  implantVisits: {
    id: number;
    visitDate: string;
    remark: string | null;
    staff: string | null;
    teeth: {
      id: number;
      toothNo: string | null;
      implantBrand: string | null;
      implantModel: string | null;
      abutment: string | null;
      graft: string | null;
    }[];
  }[];
  pendings: {
    id: number;
    teeth: string;
    extractionDate: string | null;
    remark: string;
  }[];
  orthodontics: {
    id: number;
    category: OrthodonticsCategory;
    applianceModel: string;
    lastVisitDate: string | null;
    daysSinceLastVisit: number | null;
    remark: string;
    doctor: string;
  }[];
};

export type PatientVisit = {
  id: number;
  patientId: number;
  visitDate: string;
  startTime: string;
  endTime: string;
  kind: VisitKind;
  status: VisitStatus;
  doctor: string;
  /** 来自关联病历的配台（就诊本身不存） */
  nurse?: string;
  remark: string;
  medicalRecordIds: number[];
  chargeOrderIds: number[];
  /** 该就诊收费合计 */
  paidAmount?: number;
  /** 初诊治疗收费单：应收/已收/欠费 */
  receivable?: number | null;
  coursePaid?: number | null;
  owed?: number | null;
  /** 关联的预约；有值表示已开始接诊 */
  appointmentId?: number | null;
};

export type MedicalRecord = {
  id: number;
  patientId: number;
  visitId: number | null;
  type: MedicalRecordType;
  visitDate: string;
  visitTime: string;
  doctor: string;
  nurse: string;
  chiefComplaint: string;
  presentIllness: string;
  pastHistory: string;
  oralExam: ToothEntry[];
  auxiliaryExam: string;
  diagnosis: ToothEntry[];
  treatmentPlan: PlanItem[];
  treatment: TreatmentEntry[];
  advice: string;
  remark: string;
  /** 复诊关联的治疗计划组 id */
  planItemIds: number[];
  /** 本病历标记完成的治疗计划明细行 id */
  completedPlanLineIds: number[];
  images: PatientImage[];
  updatedAt: string;
};

export type ChargeOrder = {
  id: number;
  patientId: number;
  visitId: number | null;
  isCourse: boolean;
  recordId: number | null;
  planDirty: boolean;
  chargeDate: string;
  status: "normal" | "void";
  state: ChargeState;
  receivable: number;
  paid: number;
  owed: number;
  remark: string;
  items: {
    id: number;
    feeItemId: number | null;
    name: string;
    teeth: string;
    unitPrice: number;
    quantity: number;
    amount: number;
  }[];
  payments: {
    id: number;
    amount: number;
    method: string;
    doctor: string;
    paidAt: string;
    visitId: number | null;
    visitDate: string | null;
    visitKind: VisitKind | null;
  }[];
};

export type ChargesResponse = {
  summary: { receivable: number; paid: number; owed: number };
  orders: ChargeOrder[];
};

export type CourseChargeResult = {
  order: ChargeOrder;
  unquotedCount: number;
};

export type PatientTab =
  "info" | "visits" | "records" | "images" | "followUp" | "charges";
