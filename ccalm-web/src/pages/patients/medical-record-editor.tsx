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
      planItemId?: number;
      planItemIndex?: number;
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
      lines: g.lines ?? [],
      text: g.text ?? "",
    })),
    treatment: (record?.treatment ?? []).map((e) => ({ ...e })),
    advice: record?.advice ?? "",
    remark: record?.remark ?? "",
    planLinks: record
      ? record.planLinks.map((l) => ({
          planItemId: l.planItemId,
          completes: l.completes,
        }))
      : plan?.startItemId != null
        ? [{ planItemId: plan.startItemId, completes: false }]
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

  function setLink(planItemId: number, link: boolean, completes: boolean) {
    setForm((f) => ({
      ...f,
      planLinks: [
        ...f.planLinks.filter((l) => l.planItemId !== planItemId),
        ...(link ? [{ planItemId, completes }] : []),
      ],
    }));
  }

  function linkFor(item: { id?: number }, index: number) {
    return form.planLinks.find((l) =>
      item.id != null ? l.planItemId === item.id : l.planItemIndex === index,
    );
  }

  function setRowLink(
    item: { id?: number },
    index: number,
    link: boolean,
    completes: boolean,
  ) {
    setForm((f) => ({
      ...f,
      planLinks: [
        ...f.planLinks.filter((l) =>
          item.id != null
            ? l.planItemId !== item.id
            : l.planItemIndex !== index,
        ),
        ...(link
          ? [
              {
                ...(item.id != null
                  ? { planItemId: item.id }
                  : { planItemIndex: index }),
                completes,
              },
            ]
          : []),
      ],
    }));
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
      const planLinks = form.planLinks.filter(
        (l) =>
          l.planItemId != null ||
          (l.planItemIndex != null && l.planItemIndex < cleanPlan.length),
      );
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
          <CardContent className="flex flex-col gap-4">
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
                    <PlanQuoteView item={plan.items[index]} />
                  )}
                  renderExtra={(index) => {
                    const item = plan.items[index];
                    if (item.id == null) return null;
                    const id = item.id;
                    const link = form.planLinks.find(
                      (l) => l.planItemId === id,
                    );
                    const doneHere = record?.planLinks.some(
                      (l) => l.planItemId === id && l.completes,
                    );
                    if (item.doneDate && !doneHere) {
                      return (
                        <Badge variant="secondary" className="h-auto text-sm">
                          已完成 {item.doneDate}
                        </Badge>
                      );
                    }
                    return (
                      <div className="flex items-center gap-4">
                        <label className="flex items-center gap-2">
                          <Checkbox
                            checked={link != null}
                            onCheckedChange={(checked) =>
                              setLink(id, checked, false)
                            }
                          />
                          本次处理
                        </label>
                        <label className="flex items-center gap-2">
                          <Checkbox
                            checked={link?.completes ?? false}
                            disabled={link == null}
                            onCheckedChange={(checked) =>
                              setLink(id, true, checked)
                            }
                          />
                          本行已完成
                        </label>
                      </div>
                    );
                  }}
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
                      renderGroupExtra={
                        form.type === "first" || form.type === "orthoFirst"
                          ? (item, index) => (
                              <div className="flex items-center gap-4 text-sm">
                                <label className="flex items-center gap-2">
                                  <Checkbox
                                    checked={linkFor(item, index) != null}
                                    onCheckedChange={(checked) =>
                                      setRowLink(
                                        item,
                                        index,
                                        checked === true,
                                        false,
                                      )
                                    }
                                  />
                                  本次处理
                                </label>
                                <label className="flex items-center gap-2">
                                  <Checkbox
                                    checked={
                                      linkFor(item, index)?.completes ?? false
                                    }
                                    onCheckedChange={(checked) =>
                                      setRowLink(
                                        item,
                                        index,
                                        true,
                                        checked === true,
                                      )
                                    }
                                  />
                                  本行已完成
                                </label>
                              </div>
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
