import * as React from "react";
import dayjs from "dayjs";
import { ChevronLeft } from "lucide-react";
import { useBlocker } from "react-router-dom";
import { toast } from "sonner";

import { DatePickerField } from "@/components/date-picker-field";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "cn";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errorMessage";
import type { FeeCategory } from "@/lib/fee-catalog/types";
import type { LabCase } from "@/lib/lab-cases/types";
import type { PatientImage } from "@/lib/patient-images/categories";
import {
  cleanPlanItems,
  planLinesKeptOnSave,
  cleanToothEntries,
  cleanTreatmentEntries,
  hasTreatment,
  isTreatmentRequired,
  isReturnRecordType,
  isTeethSubsetOfGroup,
  isEntryField,
  MEDICAL_RECORD_FIELDS,
  MEDICAL_RECORD_TYPE_OPTIONS,
  medicalRecordFieldLabel,
  medicalRecordTypeLabel,
  openCourseForRecords,
  returnPlanForCourse,
  type MedicalRecordEntryField,
  type MedicalRecordTextField,
  type MedicalRecordType,
  type PlanItem,
  type ToothEntry,
  type TreatmentEntry,
  shouldInsertRelatedImages,
} from "@/lib/medical-records/record-types";
import { formatStaffNames } from "@/lib/staff-names";
import { useAuth } from "@/lib/use-auth";
import {
  findSameDayRecord,
  SAME_DAY_RECORD_MESSAGE,
} from "@/lib/medical-records/same-day-record";
import {
  pickPendingVisitId,
  pickSameDayVisitId,
} from "@/lib/visits/pending-visit";
import {
  ORTHO_VISIT_REMARK,
  visitKindLabel,
  visitTimeRange,
} from "@/lib/visits/visit-options";
import { FeeCatalogPanel } from "./fee-catalog-panel";
import { MedicalRecordRelatedImagesField } from "./medical-record-related-images";
import type { MedicalRecord, PatientVisit } from "./patient-detail-types";
import { PhraseTextarea } from "./phrase-textarea";
import {
  PlanGroupsField,
  type PlanGroupsFieldHandle,
} from "./plan-groups-field";
import { PlanQuoteView } from "./plan-quote";
import { RootCanalField } from "./root-canal-field";
import { StaffCombobox, StaffSelect } from "./staff-combobox";
import { ToothEntriesField, ToothEntriesView } from "./tooth-entries-field";
import { TreatmentLabField } from "./treatment-lab-field";

type FormState = Record<MedicalRecordTextField, string> &
  Record<
    Exclude<MedicalRecordEntryField, "treatmentPlan" | "treatment">,
    ToothEntry[]
  > & {
    treatment: TreatmentEntry[];
    treatmentPlan: PlanItem[];
    type: MedicalRecordType;
    courseId: string;
    visitLink: string;
    visitDate: string;
    visitTime: string;
    doctor: string;
    nurse: string;
    planItemIds: number[];
    completedPlanLines: {
      planLineId?: number;
      planLineKey?: string;
    }[];
    images: PatientImage[];
  };

/** 复诊所属初诊的治疗计划；startItemId 为从哪一行点进来写复诊，doctor 为初诊医生 */
export type ReturnPlan = {
  items: PlanItem[];
  startItemId: number | null;
  doctor: string;
  returnType: "return" | "orthoReturn";
};

const NEW_VISIT = "new";
const NEW_COURSE = "new";

function initialPlanItemIds(plan: ReturnPlan | null): number[] {
  const id = plan?.startItemId ?? plan?.items[0]?.id;
  return id != null ? [id] : [];
}

/** 新病历默认挂到当天还没写病历的就诊（正畸名单点过「就诊」或已挂号），没有才新建 */
function defaultVisitLink(
  record: MedicalRecord | null,
  visits: PatientVisit[],
  initialVisitId: number | null,
): string {
  if (record) {
    return record.visitId != null ? String(record.visitId) : NEW_VISIT;
  }
  // 从工作台「待写病历」点进来时，直接挂到那一次就诊
  if (initialVisitId != null && visits.some((v) => v.id === initialVisitId)) {
    return String(initialVisitId);
  }
  const today = dayjs().format("YYYY-MM-DD");
  const pending = pickPendingVisitId(visits, today);
  if (pending != null) return String(pending);
  const sameDay = pickSameDayVisitId(visits, today);
  return sameDay == null ? NEW_VISIT : String(sameDay);
}

function toForm(
  record: MedicalRecord | null,
  plan: ReturnPlan | null,
  visits: PatientVisit[],
  defaultDoctor: string,
  initialVisitId: number | null,
  courses: MedicalRecord[] | undefined,
): FormState {
  const visitLink = defaultVisitLink(record, visits, initialVisitId);
  const visit = visits.find((v) => String(v.id) === visitLink);
  const ortho = visit?.remark === ORTHO_VISIT_REMARK;
  const course = courses ? openCourseForRecords(courses, ortho) : null;
  if (course) plan = returnPlanForCourse(course);
  const firstType = courses && ortho ? "orthoFirst" : "first";
  return {
    type: record
      ? plan && isReturnRecordType(record.type)
        ? plan.returnType
        : record.type
      : plan
        ? plan.returnType
        : firstType,
    courseId: course ? String(course.id) : NEW_COURSE,
    visitLink,
    visitDate:
      visit?.visitDate ?? record?.visitDate ?? dayjs().format("YYYY-MM-DD"),
    visitTime: visit
      ? (visit.startTime ?? "")
      : (record?.visitTime ?? dayjs().format("HH:mm")),
    doctor: record
      ? record.doctor || plan?.doctor || defaultDoctor
      : visit?.doctor || plan?.doctor || defaultDoctor,
    nurse: record?.nurse ?? "",
    chiefComplaint: record?.chiefComplaint ?? "",
    presentIllness: record?.presentIllness ?? "",
    pastHistory: record?.pastHistory ?? "",
    oralExam: record?.oralExam ?? [],
    auxiliaryExam: record?.auxiliaryExam ?? "",
    diagnosis: record?.diagnosis ?? [],
    treatmentPlan: (record?.treatmentPlan ?? []).slice(0, 1).map((g) => ({
      ...g,
      lines: (g.lines ?? []).map((line) =>
        line.id != null || line.clientKey
          ? line
          : { ...line, clientKey: crypto.randomUUID() },
      ),
      text: g.text ?? "",
    })),
    treatment: (record?.treatment ?? []).map((e) => ({ ...e })),
    advice: record?.advice ?? "",
    remark: record?.remark ?? "",
    planItemIds: record ? [...record.planItemIds] : initialPlanItemIds(plan),
    completedPlanLines: record
      ? record.completedPlanLineIds.map((planLineId) => ({ planLineId }))
      : [],
    images: record?.images ?? [],
  };
}

export function MedicalRecordEditor({
  patientId,
  record,
  plan: fixedPlan,
  visits,
  records,
  initialVisitId = null,
  courses,
  onCancel,
  onSaved,
}: {
  patientId: number;
  record: MedicalRecord | null;
  plan: ReturnPlan | null;
  visits: PatientVisit[];
  records: Pick<MedicalRecord, "id" | "visitDate">[];
  /** 新建病历时默认挂到的就诊（工作台「待写病历」入口） */
  initialVisitId?: number | null;
  courses?: MedicalRecord[];
  onCancel: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const { me } = useAuth();
  const [initialForm] = React.useState<FormState>(() =>
    toForm(
      record,
      fixedPlan,
      visits,
      me?.displayName ?? "",
      initialVisitId,
      courses,
    ),
  );
  const [form, setForm] = React.useState(initialForm);
  const [saving, setSaving] = React.useState(false);
  const [leaving, setLeaving] = React.useState(false);
  const [feeCategories, setFeeCategories] = React.useState<FeeCategory[]>([]);
  const [feeCatalogOpen, setFeeCatalogOpen] = React.useState(false);
  const [labCases, setLabCases] = React.useState<LabCase[]>([]);
  const planGroupsRef = React.useRef<PlanGroupsFieldHandle>(null);

  const course = courses?.find((c) => String(c.id) === form.courseId);
  const plan = courses
    ? course
      ? returnPlanForCourse(course)
      : null
    : fixedPlan;
  const courseItems = [
    { value: NEW_COURSE, label: "新初诊" },
    ...(courses ?? []).map((c) => {
      const group = c.treatmentPlan[0];
      return {
        value: String(c.id),
        label: [
          c.visitDate,
          medicalRecordTypeLabel(c.type),
          group?.teeth,
          group?.lines.map((line) => line.name).join("、"),
        ]
          .filter(Boolean)
          .join(" "),
      };
    }),
  ];

  const dirty = JSON.stringify(form) !== JSON.stringify(initialForm);
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty &&
      (currentLocation.pathname !== nextLocation.pathname ||
        new URLSearchParams(nextLocation.search).get("tab") !== "records"),
  );

  React.useEffect(() => {
    if (!dirty) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  function cancel() {
    if (dirty) setLeaving(true);
    else onCancel();
  }

  function stay() {
    setLeaving(false);
    if (blocker.state === "blocked") blocker.reset();
  }

  function leave() {
    if (blocker.state === "blocked") blocker.proceed();
    else onCancel();
  }

  React.useEffect(() => {
    api<LabCase[]>("GET", `/lab-cases?patientId=${patientId}`)
      .then(setLabCases)
      .catch((e: unknown) => toast.error(errorMessage(e)));
  }, [patientId]);

  const seatableCases = labCases.filter(
    (c) =>
      c.status === "pending_seat" ||
      (c.status === "seated" &&
        record != null &&
        c.seatedRecordId === record.id),
  );

  const lockedReturnType =
    plan?.returnType ??
    (record && isReturnRecordType(record.type) ? record.type : null);
  const typeOptions = MEDICAL_RECORD_TYPE_OPTIONS.filter((opt) =>
    lockedReturnType
      ? opt.value === lockedReturnType
      : !isReturnRecordType(opt.value),
  );
  const showFeeCatalog =
    MEDICAL_RECORD_FIELDS[form.type].includes("treatmentPlan");

  React.useEffect(() => {
    if (!showFeeCatalog) return;
    api<FeeCategory[]>("GET", "/fee-catalog")
      .then(setFeeCategories)
      .catch((e: unknown) => toast.error(errorMessage(e)));
  }, [showFeeCatalog]);

  /** 编辑原就诊上的病历可改日期时间并同步就诊；挂到其他已有就诊时以该就诊为准 */
  const linkedVisit = visits.find((v) => String(v.id) === form.visitLink);
  const ownVisit = linkedVisit != null && linkedVisit.id === record?.visitId;
  const visitLocked = linkedVisit != null && !ownVisit;

  const visitItems = [
    { value: NEW_VISIT, label: "新建就诊（按上面的日期时间）" },
    ...visits.map((v) => ({
      value: String(v.id),
      label: `${v.visitDate} ${visitTimeRange(v.startTime, v.endTime)} ${visitKindLabel(v.kind)}`,
    })),
  ];
  const relatedVisitId =
    form.visitLink === NEW_VISIT ? null : Number(form.visitLink);
  const relatedImagesField = (
    <Field>
      <FieldLabel>相关影像</FieldLabel>
      <MedicalRecordRelatedImagesField
        patientId={patientId}
        visits={visits}
        visitId={relatedVisitId}
        images={form.images}
        onValueChange={(images) => set("images", images)}
      />
    </Field>
  );

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  function switchCourse(courseId: string) {
    const next = courses?.find((c) => String(c.id) === courseId);
    const nextPlan = next ? returnPlanForCourse(next) : null;
    const firstType =
      linkedVisit?.remark === ORTHO_VISIT_REMARK ? "orthoFirst" : "first";
    setForm((f) => ({
      ...f,
      courseId,
      type: nextPlan ? nextPlan.returnType : firstType,
      planItemIds: initialPlanItemIds(nextPlan),
      completedPlanLines: [],
      doctor:
        linkedVisit?.doctor || nextPlan?.doctor || me?.displayName || f.doctor,
    }));
  }

  function isCompletedHere(line: { id?: number; clientKey?: string }) {
    return form.completedPlanLines.some((l) =>
      line.id != null
        ? l.planLineId === line.id
        : l.planLineKey === line.clientKey,
    );
  }

  function setLineCompleted(
    line: { id?: number; clientKey?: string },
    completed: boolean,
  ) {
    setForm((f) => ({
      ...f,
      completedPlanLines: [
        ...f.completedPlanLines.filter((l) =>
          line.id != null
            ? l.planLineId !== line.id
            : l.planLineKey !== line.clientKey,
        ),
        ...(completed
          ? [
              {
                ...(line.id != null
                  ? { planLineId: line.id }
                  : { planLineKey: line.clientKey }),
              },
            ]
          : []),
      ],
    }));
  }

  function renderLineChecks(line: {
    id?: number;
    clientKey?: string;
    doneDate?: string | null;
  }) {
    const completedHere = isCompletedHere(line);
    const completedByThisRecord =
      line.id != null &&
      (record?.completedPlanLineIds.includes(line.id) ?? false);
    if (line.doneDate && !completedHere && !completedByThisRecord) {
      return (
        <span className="text-sm text-primary">已完成{line.doneDate}</span>
      );
    }
    return (
      <div className="flex items-center gap-4 text-sm">
        <label className="flex items-center gap-2">
          <Checkbox
            checked={completedHere}
            onCheckedChange={(checked) =>
              setLineCompleted(line, checked === true)
            }
          />
          本行已完成
        </label>
      </div>
    );
  }
  async function save() {
    if (!form.doctor.trim()) {
      toast.error("请选择医生");
      return;
    }
    const saveDate = visitLocked ? linkedVisit.visitDate : form.visitDate;
    if (findSameDayRecord(records, saveDate, record?.id)) {
      toast.error(SAME_DAY_RECORD_MESSAGE);
      return;
    }
    const treatment = cleanTreatmentEntries(form.treatment);
    if (isTreatmentRequired(form.type) && !hasTreatment(treatment)) {
      toast.error("请填写处置");
      return;
    }
    const planGroup = showFeeCatalog ? form.treatmentPlan[0] : undefined;
    const outsideLine = planGroup
      ? planLinesKeptOnSave(planGroup).find(
          (line) =>
            !isTeethSubsetOfGroup(line.teeth.trim(), planGroup.teeth.trim()),
        )
      : undefined;
    if (outsideLine) {
      toast.error(`治疗计划「${outsideLine.name}」的牙位不在整组牙位内`);
      return;
    }
    if (
      showFeeCatalog &&
      cleanPlanItems(form.treatmentPlan).some((group) => !group.lines.length)
    ) {
      toast.error("请选择治疗计划项目");
      return;
    }
    if (
      form.treatment.some(
        (e) =>
          (e.labImpress || e.labSeated) && !e.teeth.trim() && !e.text.trim(),
      )
    ) {
      toast.error("请填写取模或戴入所在的处置");
      return;
    }
    if (treatment.some((e) => e.labSeated && e.labSeatId == null)) {
      toast.error("请选择要戴入的加工件");
      return;
    }
    setSaving(true);
    try {
      const cleanPlan = cleanPlanItems(form.treatmentPlan);
      const firstVisit = form.type === "first" || form.type === "orthoFirst";
      const keptLines =
        firstVisit && form.treatmentPlan[0]
          ? planLinesKeptOnSave(form.treatmentPlan[0])
          : [];
      const completedPlanLines: {
        planLineId?: number;
        planLineIndex?: number;
      }[] = [];
      if (firstVisit) {
        for (const l of form.completedPlanLines) {
          if (l.planLineId != null) {
            if (keptLines.some((line) => line.id === l.planLineId)) {
              completedPlanLines.push({ planLineId: l.planLineId });
            }
            continue;
          }
          if (!l.planLineKey) continue;
          const planLineIndex = keptLines.findIndex(
            (line) => line.clientKey === l.planLineKey,
          );
          if (planLineIndex >= 0) {
            completedPlanLines.push({ planLineIndex });
          }
        }
      } else {
        for (const l of form.completedPlanLines) {
          if (l.planLineId != null) {
            completedPlanLines.push({ planLineId: l.planLineId });
          }
        }
      }
      const body = {
        patientId,
        type: form.type,
        visitId: form.visitLink === NEW_VISIT ? null : Number(form.visitLink),
        createVisit: form.visitLink === NEW_VISIT,
        visitDate: visitLocked ? linkedVisit.visitDate : form.visitDate,
        visitTime: visitLocked ? linkedVisit.startTime : form.visitTime,
        doctor: form.doctor.trim(),
        nurse: formatStaffNames(form.nurse),
        chiefComplaint: form.chiefComplaint.trim(),
        presentIllness: form.presentIllness.trim(),
        pastHistory: form.pastHistory.trim(),
        oralExam: cleanToothEntries(form.oralExam),
        auxiliaryExam: form.auxiliaryExam.trim(),
        diagnosis: cleanToothEntries(form.diagnosis),
        treatmentPlan: cleanPlan,
        treatment,
        advice: form.advice.trim(),
        remark: form.remark.trim(),
        planItemIds: isReturnRecordType(form.type)
          ? form.planItemIds
          : undefined,
        completedPlanLines,
        imageIds: form.images.map((image) => image.id),
      };
      if (record) {
        await api("PUT", `/medical-records/${record.id}`, {
          ...body,
          updatedAt: record.updatedAt,
        });
      } else {
        await api("POST", "/medical-records", body);
      }
      toast.success("已保存");
      await onSaved();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className={cn(
        "grid min-h-0 flex-1 gap-4",
        showFeeCatalog && "lg:grid-cols-[18rem_minmax(0,1fr)]",
      )}
    >
      {showFeeCatalog ? (
        <FeeCatalogPanel
          fillHeight
          className="max-lg:hidden"
          categories={feeCategories}
          onPick={(fee) => planGroupsRef.current?.addFee(fee)}
        />
      ) : null}
      <Card className="flex min-h-0 flex-1 flex-col">
        <CardHeader className="flex shrink-0 flex-col gap-4">
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={cancel}
              >
                <ChevronLeft />
              </Button>
              <CardTitle>{record ? "编辑病历" : "新建病历"}</CardTitle>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" onClick={cancel}>
                取消
              </Button>
              <Button
                type="button"
                disabled={saving}
                onClick={() => void save()}
              >
                保存
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {courses?.length ? (
              <Select
                items={courseItems}
                value={form.courseId}
                onValueChange={(v: string | null) => {
                  if (v && v !== form.courseId) switchCourse(v);
                }}
              >
                <SelectTrigger className="max-w-md">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {courseItems.map((item) => (
                      <SelectItem key={item.value} value={item.value}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            ) : null}
            {typeOptions.map((opt) => (
              <Button
                key={opt.value}
                type="button"
                variant={form.type === opt.value ? "default" : "outline"}
                onClick={() => set("type", opt.value)}
              >
                {opt.label}
              </Button>
            ))}
          </div>
        </CardHeader>
        <ScrollArea className="min-h-0 flex-1">
          <CardContent className="flex flex-col gap-4 overflow-x-auto">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
              <Field>
                <FieldLabel>
                  医生
                  <span className="text-destructive">*</span>
                </FieldLabel>
                <StaffSelect
                  pool="doctors"
                  value={form.doctor}
                  onValueChange={(v) => set("doctor", v)}
                />
              </Field>
              <Field>
                <FieldLabel>配台</FieldLabel>
                <StaffCombobox
                  multiple
                  pool="assistants"
                  value={form.nurse}
                  onValueChange={(v) => set("nurse", v)}
                />
              </Field>
              <Field>
                <FieldLabel>就诊日期</FieldLabel>
                <DatePickerField
                  className="h-8 justify-between rounded-2xl border-transparent bg-input/50 px-2.5 font-normal hover:bg-input/50 aria-expanded:bg-input/50 dark:bg-input/50 dark:hover:bg-input/50"
                  value={form.visitDate}
                  onValueChange={(v) => set("visitDate", v)}
                  disabled={visitLocked}
                  hideIcon
                  showChevron
                />
              </Field>
              <Field>
                <FieldLabel>就诊时间</FieldLabel>
                <Input
                  type="time"
                  aria-label="就诊时间"
                  className="appearance-none [&::-webkit-calendar-picker-indicator]:hidden [&::-webkit-calendar-picker-indicator]:appearance-none"
                  value={form.visitTime}
                  onChange={(e) => set("visitTime", e.target.value)}
                  disabled={visitLocked}
                />
              </Field>
              <Field>
                <FieldLabel>关联就诊</FieldLabel>
                <Select
                  items={visitItems}
                  value={form.visitLink}
                  onValueChange={(v: string | null) => {
                    if (!v) return;
                    const visit = visits.find((x) => String(x.id) === v);
                    setForm((f) => ({
                      ...f,
                      visitLink: v,
                      visitDate: visit?.visitDate ?? f.visitDate,
                      visitTime: visit ? (visit.startTime ?? "") : f.visitTime,
                      doctor: record
                        ? f.doctor || visit?.doctor || ""
                        : visit?.doctor || f.doctor,
                    }));
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {visitItems.map((item) => (
                        <SelectItem key={item.value} value={item.value}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
                {visitLocked ? (
                  <FieldDescription>
                    已关联就诊，日期时间以该就诊为准
                  </FieldDescription>
                ) : ownVisit ? (
                  <FieldDescription>
                    修改日期时间会同步到该就诊
                  </FieldDescription>
                ) : null}
              </Field>
            </div>

            {plan ? (
              <Field>
                <FieldLabel>治疗计划</FieldLabel>
                <ToothEntriesView
                  entries={plan.items}
                  hideText
                  renderDetail={(index) => (
                    <PlanQuoteView
                      item={plan.items[index]}
                      renderLineExtra={(line) => renderLineChecks(line)}
                    />
                  )}
                />
              </Field>
            ) : null}

            {shouldInsertRelatedImages(form.type, null)
              ? relatedImagesField
              : null}

            {MEDICAL_RECORD_FIELDS[form.type].map((field) => (
              <React.Fragment key={field}>
                <Field>
                  <FieldLabel>
                    {medicalRecordFieldLabel(field)}
                    {field === "treatment" && isTreatmentRequired(form.type) ? (
                      <span className="text-destructive">*</span>
                    ) : null}
                  </FieldLabel>
                  {field === "treatmentPlan" ? (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        className="lg:hidden"
                        onClick={() => setFeeCatalogOpen(true)}
                      >
                        收费项目
                      </Button>
                      <PlanGroupsField
                        ref={planGroupsRef}
                        value={form.treatmentPlan}
                        onValueChange={(v) => set("treatmentPlan", v)}
                        renderLineExtra={
                          form.type === "first" || form.type === "orthoFirst"
                            ? (line) => renderLineChecks(line)
                            : undefined
                        }
                      />
                    </>
                  ) : isEntryField(field) ? (
                    field === "treatment" ? (
                      <ToothEntriesField<TreatmentEntry>
                        value={form.treatment}
                        onValueChange={(v) => set("treatment", v)}
                        phraseField={field}
                        renderDetail={(entry, update, index) => (
                          <>
                            <RootCanalField
                              teeth={entry.teeth}
                              text={entry.text}
                              onChange={(next) => update({ text: next })}
                            />
                            <TreatmentLabField
                              entry={entry}
                              seatCases={seatableCases.filter(
                                (c) =>
                                  !form.treatment.some(
                                    (other, i) =>
                                      i !== index &&
                                      other.labSeated &&
                                      other.labSeatId === c.id,
                                  ),
                              )}
                              onChange={update}
                            />
                          </>
                        )}
                      />
                    ) : (
                      <ToothEntriesField
                        value={form[field]}
                        onValueChange={(v) => set(field, v)}
                        phraseField={field}
                      />
                    )
                  ) : (
                    <PhraseTextarea
                      field={field}
                      value={form[field]}
                      onChange={(next) => set(field, next)}
                    />
                  )}
                </Field>
                {shouldInsertRelatedImages(form.type, field)
                  ? relatedImagesField
                  : null}
              </React.Fragment>
            ))}
          </CardContent>
        </ScrollArea>
      </Card>
      {showFeeCatalog ? (
        <Dialog open={feeCatalogOpen} onOpenChange={setFeeCatalogOpen}>
          <DialogContent className="flex h-[min(36rem,calc(100svh-2rem))] flex-col">
            <DialogHeader>
              <DialogTitle>收费项目</DialogTitle>
            </DialogHeader>
            <FeeCatalogPanel
              embedded
              fillHeight
              className="min-h-0 flex-1"
              categories={feeCategories}
              onPick={(fee) => planGroupsRef.current?.addFee(fee)}
            />
          </DialogContent>
        </Dialog>
      ) : null}
      <AlertDialog
        open={leaving || blocker.state === "blocked"}
        onOpenChange={(open) => {
          if (!open) stay();
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>放弃修改</AlertDialogTitle>
            <AlertDialogDescription>
              病历还没有保存，确定离开吗？
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>继续编辑</AlertDialogCancel>
            <AlertDialogAction onClick={leave}>离开</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
