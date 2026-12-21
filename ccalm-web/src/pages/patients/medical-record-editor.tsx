import * as React from "react";
import dayjs from "dayjs";
import { ChevronLeft } from "lucide-react";
import { toast } from "sonner";

import { DatePickerField } from "@/components/date-picker-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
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
import type { PatientImage } from "@/lib/patient-images/categories";
import {
  cleanPlanItems,
  planLinesKeptOnSave,
  cleanToothEntries,
  hasTreatment,
  isTreatmentRequired,
  isReturnRecordType,
  isEntryField,
  MEDICAL_RECORD_FIELDS,
  MEDICAL_RECORD_TYPE_OPTIONS,
  medicalRecordFieldLabel,
  type MedicalRecordEntryField,
  type MedicalRecordTextField,
  type MedicalRecordType,
  type PlanItem,
  type ToothEntry,
  shouldInsertRelatedImages,
} from "@/lib/medical-records/record-types";
import { formatStaffNames } from "@/lib/staff-names";
import { useAuth } from "@/lib/use-auth";
import { pickPendingVisitId } from "@/lib/visits/pending-visit";
import { visitKindLabel, visitTimeRange } from "@/lib/visits/visit-options";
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
import { StaffCombobox } from "./staff-combobox";
import { ToothEntriesField, ToothEntriesView } from "./tooth-entries-field";

/** 处置行可附带加工件勾选（不写入病历 JSON） */
type TreatmentLabEntry = ToothEntry & {
  labImpress?: boolean;
  labSeated?: boolean;
};

type FormState = Record<MedicalRecordTextField, string> &
  Record<
    Exclude<MedicalRecordEntryField, "treatmentPlan" | "treatment">,
    ToothEntry[]
  > & {
    treatment: TreatmentLabEntry[];
    treatmentPlan: PlanItem[];
    type: MedicalRecordType;
    visitLink: string;
    visitDate: string;
    visitTime: string;
    doctor: string;
    nurse: string;
    planLinks: {
      planLineId?: number;
      planLineKey?: string;
      completes: boolean;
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
  const pending = pickPendingVisitId(visits, dayjs().format("YYYY-MM-DD"));
  return pending == null ? NEW_VISIT : String(pending);
}

function toForm(
  record: MedicalRecord | null,
  plan: ReturnPlan | null,
  visits: PatientVisit[],
  defaultDoctor: string,
  initialVisitId: number | null,
): FormState {
  return {
    type: record?.type ?? (plan ? plan.returnType : "first"),
    visitLink: defaultVisitLink(record, visits, initialVisitId),
    visitDate: record?.visitDate ?? dayjs().format("YYYY-MM-DD"),
    visitTime: record?.visitTime ?? dayjs().format("HH:mm"),
    doctor: record?.doctor || plan?.doctor || defaultDoctor,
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
    planLinks: record
      ? record.planLinks.map((l) => ({
          planLineId: l.planLineId,
          completes: l.completes,
        }))
      : [],
    images: record?.images ?? [],
  };
}

export function MedicalRecordEditor({
  patientId,
  record,
  plan,
  visits,
  initialVisitId = null,
  onCancel,
  onSaved,
}: {
  patientId: number;
  record: MedicalRecord | null;
  plan: ReturnPlan | null;
  visits: PatientVisit[];
  /** 新建病历时默认挂到的就诊（工作台「待写病历」入口） */
  initialVisitId?: number | null;
  onCancel: () => void;
  onSaved: () => void | Promise<void>;
}) {
  const { me } = useAuth();
  const [form, setForm] = React.useState<FormState>(() =>
    toForm(record, plan, visits, me?.displayName ?? "", initialVisitId),
  );
  const [saving, setSaving] = React.useState(false);
  const [feeCategories, setFeeCategories] = React.useState<FeeCategory[]>([]);
  const planGroupsRef = React.useRef<PlanGroupsFieldHandle>(null);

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

  /** 关联了已有就诊时，日期时间以该就诊为准 */
  const linkedVisit = visits.find((v) => String(v.id) === form.visitLink);
  const visitLocked = linkedVisit != null;

  React.useEffect(() => {
    const visit = visits.find((v) => String(v.id) === form.visitLink);
    if (!visit) return;
    setForm((f) => {
      const visitTime = visit.startTime ?? "";
      if (f.visitDate === visit.visitDate && f.visitTime === visitTime) {
        return f;
      }
      return { ...f, visitDate: visit.visitDate, visitTime };
    });
  }, [form.visitLink, visits]);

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

  function linkFor(line: { id?: number; clientKey?: string }) {
    return form.planLinks.find((l) =>
      line.id != null
        ? l.planLineId === line.id
        : l.planLineKey === line.clientKey,
    );
  }

  function setRowLink(
    line: { id?: number; clientKey?: string },
    link: boolean,
    completes: boolean,
  ) {
    setForm((f) => ({
      ...f,
      planLinks: [
        ...f.planLinks.filter((l) =>
          line.id != null
            ? l.planLineId !== line.id
            : l.planLineKey !== line.clientKey,
        ),
        ...(link
          ? [
              {
                ...(line.id != null
                  ? { planLineId: line.id }
                  : { planLineKey: line.clientKey }),
                completes,
              },
            ]
          : []),
      ],
    }));
  }

  function renderLineChecks(
    line: { id?: number; clientKey?: string; doneDate?: string | null },
    doneHere: boolean,
  ) {
    const link = linkFor(line);
    if (line.doneDate && !doneHere) {
      return (
        <Badge variant="secondary" className="h-auto text-sm">
          已完成 {line.doneDate}
        </Badge>
      );
    }
    return (
      <div className="flex items-center gap-4 text-sm">
        <label className="flex items-center gap-2">
          <Checkbox
            checked={link != null}
            onCheckedChange={(checked) =>
              setRowLink(line, checked === true, false)
            }
          />
          本次处理
        </label>
        <label className="flex items-center gap-2">
          <Checkbox
            checked={link?.completes ?? false}
            disabled={link == null}
            onCheckedChange={(checked) =>
              setRowLink(line, true, checked === true)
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
    const treatment = cleanToothEntries(form.treatment);
    if (isTreatmentRequired(form.type) && !hasTreatment(treatment)) {
      toast.error("请填写处置");
      return;
    }
    if (plan && !form.planLinks.length) {
      toast.error("请至少勾选一行治疗计划");
      return;
    }
    const labImpressions = form.treatment
      .filter((e) => e.labImpress)
      .map((e) => ({
        teeth: e.teeth.trim(),
      }));
    const labSeatings = form.treatment
      .filter((e) => e.labSeated)
      .map((e) => ({
        teeth: e.teeth.trim() || undefined,
      }));
    setSaving(true);
    try {
      const cleanPlan = cleanPlanItems(form.treatmentPlan);
      const firstVisit = form.type === "first" || form.type === "orthoFirst";
      const keptLines =
        firstVisit && form.treatmentPlan[0]
          ? planLinesKeptOnSave(form.treatmentPlan[0])
          : [];
      const planLinks: {
        planLineId?: number;
        planLineIndex?: number;
        completes: boolean;
      }[] = [];
      if (firstVisit) {
        for (const l of form.planLinks) {
          if (l.planLineId != null) {
            if (keptLines.some((line) => line.id === l.planLineId)) {
              planLinks.push({
                planLineId: l.planLineId,
                completes: l.completes,
              });
            }
            continue;
          }
          if (!l.planLineKey) continue;
          const planLineIndex = keptLines.findIndex(
            (line) => line.clientKey === l.planLineKey,
          );
          if (planLineIndex >= 0) {
            planLinks.push({ planLineIndex, completes: l.completes });
          }
        }
      } else {
        for (const l of form.planLinks) {
          if (l.planLineId != null) {
            planLinks.push({
              planLineId: l.planLineId,
              completes: l.completes,
            });
          }
        }
      }
      const body = {
        patientId,
        type: form.type,
        visitId: form.visitLink === NEW_VISIT ? null : Number(form.visitLink),
        createVisit: form.visitLink === NEW_VISIT,
        visitDate: linkedVisit?.visitDate ?? form.visitDate,
        visitTime: linkedVisit?.startTime ?? form.visitTime,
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
        planLinks: planLinks.length ? planLinks : undefined,
        labImpressions: labImpressions.length ? labImpressions : undefined,
        labSeatings: labSeatings.length ? labSeatings : undefined,
        imageIds: form.images.map((image) => image.id),
      };
      if (record) {
        await api("PUT", `/medical-records/${record.id}`, body);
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
                onClick={onCancel}
              >
                <ChevronLeft />
              </Button>
              <CardTitle>{record ? "编辑病历" : "新建病历"}</CardTitle>
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="secondary" onClick={onCancel}>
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
                <StaffCombobox
                  pool="doctors"
                  value={form.doctor}
                  onValueChange={(v) => set("doctor", v)}
                />
              </Field>
              <Field>
                <FieldLabel>配台</FieldLabel>
                <StaffCombobox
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
                      doctor: f.doctor || visit?.doctor || "",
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
                      renderLineExtra={(line) =>
                        renderLineChecks(
                          line,
                          record?.planLinks.some(
                            (l) =>
                              line.id != null &&
                              l.planLineId === line.id &&
                              l.completes,
                          ) ?? false,
                        )
                      }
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
                    <PlanGroupsField
                      ref={planGroupsRef}
                      value={form.treatmentPlan}
                      onValueChange={(v) => set("treatmentPlan", v)}
                      renderLineExtra={
                        form.type === "first" || form.type === "orthoFirst"
                          ? (line) =>
                              renderLineChecks(
                                line,
                                record?.planLinks.some(
                                  (l) =>
                                    line.id != null &&
                                    l.planLineId === line.id &&
                                    l.completes,
                                ) ?? false,
                              )
                          : undefined
                      }
                    />
                  ) : isEntryField(field) ? (
                    field === "treatment" ? (
                      <ToothEntriesField<TreatmentLabEntry>
                        value={form.treatment}
                        onValueChange={(v) => set("treatment", v)}
                        phraseField={field}
                        renderDetail={(entry, update) => (
                          <>
                            <RootCanalField
                              teeth={entry.teeth}
                              text={entry.text}
                              onChange={(next) => update({ text: next })}
                            />
                            <div className="flex flex-wrap items-center gap-4 text-sm">
                              <label className="flex items-center gap-2">
                                <Checkbox
                                  checked={entry.labImpress ?? false}
                                  onCheckedChange={(checked) =>
                                    update({ labImpress: checked === true })
                                  }
                                />
                                本次取模
                              </label>
                              <label className="flex items-center gap-2">
                                <Checkbox
                                  checked={entry.labSeated ?? false}
                                  onCheckedChange={(checked) =>
                                    update({ labSeated: checked === true })
                                  }
                                />
                                已戴入
                              </label>
                            </div>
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
    </div>
  );
}
