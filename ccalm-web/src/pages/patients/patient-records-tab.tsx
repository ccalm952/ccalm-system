import * as React from "react";
import { ChevronDown, ChevronUp, Plus } from "lucide-react";
import { toast } from "sonner";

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
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Spinner } from "@/components/ui/spinner";
import dayjs from "dayjs";

import { api } from "@/lib/api";
import { formatChargeAmount, sumMoney } from "@/lib/charges/charge-calc";
import { errorMessage } from "@/lib/errorMessage";
import { can } from "@/lib/permissions";
import { useAuth } from "@/lib/use-auth";
import {
  isEntryField,
  medicalRecordFieldLabel,
  MEDICAL_RECORD_FIELDS,
  type MedicalRecordField,
  medicalRecordTypeLabel,
  returnTypeForFirst,
  openCourses,
  planCourseStatus,
  planItemAmount,
  planLineProgress,
  type PlanItem,
  type ToothEntry,
  shouldInsertRelatedImages,
} from "@/lib/medical-records/record-types";
import {
  findSameDayRecord,
  SAME_DAY_RECORD_MESSAGE,
} from "@/lib/medical-records/same-day-record";
import { MedicalRecordEditor, type ReturnPlan } from "./medical-record-editor";
import { ChargePaymentDialog } from "./charge-payment-dialog";
import type {
  ChargeOrder,
  ChargesResponse,
  CourseChargeResult,
  MedicalRecord,
  PatientDetail,
  PatientVisit,
} from "./patient-detail-types";
import { formatStaffNames } from "@/lib/staff-names";
import { printInitialMedicalRecord } from "./print-initial-medical-record";
import { MedicalRecordRelatedImagesView } from "./medical-record-related-images";
import { PlanQuoteView } from "./plan-quote";
import { ToothEntriesView } from "./tooth-entries-field";

type VisitCharge = { receivable: number; owed: number };

const NO_CHARGE: VisitCharge = { receivable: 0, owed: 0 };

function addCharges(list: VisitCharge[]): VisitCharge {
  return {
    receivable: sumMoney(list.map((c) => c.receivable)),
    owed: sumMoney(list.map((c) => c.owed)),
  };
}

function ChargeSummary({
  charge,
  prefix = "",
}: {
  charge: VisitCharge;
  prefix?: string;
}) {
  return (
    <span className="flex flex-wrap items-center gap-3 text-muted-foreground tabular-nums">
      <span>
        {prefix}应收:{formatChargeAmount(charge.receivable)}
      </span>
      {charge.owed > 0 ? (
        <span className="text-destructive">
          欠费:{formatChargeAmount(charge.owed)}
        </span>
      ) : null}
    </span>
  );
}

function CourseChargeSummary({ order }: { order: ChargeOrder }) {
  return (
    <span className="flex h-5 shrink-0 flex-nowrap items-center gap-2 whitespace-nowrap text-muted-foreground tabular-nums">
      <span>应收:{formatChargeAmount(order.receivable)}</span>
      <span>已收:{formatChargeAmount(order.paid)}</span>
      {order.status === "void" ? (
        <span className="text-destructive">已作废</span>
      ) : order.owed > 0 ? (
        <span className="text-destructive">
          欠费:{formatChargeAmount(order.owed)}
        </span>
      ) : (
        <span className="text-primary">已结清</span>
      )}
    </span>
  );
}

function PlanItemStatus({
  item,
  open,
  ownHandled,
  onWriteReturn,
  onToggle,
}: {
  item: PlanItem;
  open: boolean;
  ownHandled: boolean;
  onWriteReturn?: () => void;
  onToggle: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {item.followUpCount ? (
        <span className="flex flex-wrap items-center gap-2">
          {ownHandled ? (
            <span className="text-muted-foreground">初诊已处置</span>
          ) : null}
          <Button
            type="button"
            variant="outline"
            onClick={onToggle}
            className="gap-1"
          >
            已复诊{item.followUpCount}次
            {open ? (
              <ChevronUp className="size-4" />
            ) : (
              <ChevronDown className="size-4" />
            )}
          </Button>
        </span>
      ) : ownHandled ? (
        <span className="text-muted-foreground">本次处置</span>
      ) : (
        <span className="text-muted-foreground">未开始</span>
      )}{" "}
      {item.doneDate ? (
        <span className="text-primary">已完成{item.doneDate}</span>
      ) : onWriteReturn ? (
        <Button type="button" variant="outline" onClick={onWriteReturn}>
          写复诊
        </Button>
      ) : null}
    </div>
  );
}
const ORTHO_PLAN_RE = /正畸|矫正|矫治/;
const ORTHO_CURE_RE = /正畸|矫正|矫治|弹力|托槽|弓丝|中线|斜拉|牵引|调颌|调合/;

function toothNumSet(value: string): Set<number> {
  const out = new Set<number>();
  for (const part of value.split(",")) {
    const n = Number(part.trim());
    if (Number.isInteger(n) && n > 0) out.add(n);
  }
  return out;
}

/** 处置归属哪一行计划：每条处置只归最匹配的一行，避免同次复诊在多行下全文重复 */
function treatmentForPlanItem(
  treatment: ToothEntry[],
  planItemId: number,
  planItems: PlanItem[],
): ToothEntry[] {
  const candidates = planItems.filter((p) => p.id != null);
  if (!candidates.length) return treatment;
  return treatment.filter((entry) => {
    const cureTeeth = toothNumSet(entry.teeth);
    const cureText = entry.text.trim();
    let best: { id: number; score: number; ortho: boolean } | null = null;
    for (const plan of candidates) {
      const planTeeth = toothNumSet(plan.teeth);
      const inter = [...planTeeth].filter((n) => cureTeeth.has(n)).length;
      const specificity = planTeeth.size ? inter / planTeeth.size : 0;
      const orthoPlan = ORTHO_PLAN_RE.test(plan.text);
      const orthoCure = ORTHO_CURE_RE.test(cureText);
      const sameText =
        plan.text.length > 3 && cureText.includes(plan.text.slice(0, 8));
      let score = 0;
      if (sameText) score += 100;
      if (!orthoPlan && inter > 0 && specificity >= 0.5) {
        score += orthoCure ? 5 : 40 + specificity * 30;
      }
      if (orthoPlan && (inter > 0 || cureTeeth.size === 0 || orthoCure)) {
        score += 20;
        if (orthoCure) score += 50;
      }
      if (score <= 0) continue;
      const id = plan.id as number;
      if (
        !best ||
        score > best.score ||
        (score === best.score && best.ortho && !orthoPlan) ||
        (score === best.score && orthoPlan === best.ortho && id < best.id)
      ) {
        best = { id, score, ortho: orthoPlan };
      }
    }
    return (best?.id ?? candidates[0].id) === planItemId;
  });
}

function PlanFollowUps({
  planItemId,
  planItems,
  records,
  expanded,
  visits,
  chargeByVisit,
  onEdit,
  onDelete,
  onImagesChanged,
}: {
  planItemId: number;
  planItems: PlanItem[];
  expanded: boolean;
  visits: PatientVisit[];
  records: MedicalRecord[];
  chargeByVisit: Map<number, VisitCharge>;
  onEdit?: (record: MedicalRecord) => void;
  onDelete?: (record: MedicalRecord) => void;
  onImagesChanged: () => void | Promise<void>;
}) {
  // records 已按 planItemIds 挂到本计划组的复诊；处置牙位打分只用于挑展示内容。
  // 对不上时仍展示整次复诊，避免「已复诊 N 次」点开是空的。
  const rows = records.map((r) => {
    const matched = treatmentForPlanItem(r.treatment, planItemId, planItems);
    return {
      record: r,
      treatment: matched.length || !r.treatment.length ? matched : r.treatment,
    };
  });
  if (!rows.length) return null;
  return (
    <div className="flex flex-col md:-ml-[5.5rem]">
      {rows.map(({ record: r, treatment }, index) => {
        const fields: {
          key: string;
          label: string;
          content: React.ReactNode;
          indent?: boolean;
        }[] = [
          {
            key: "treatment",
            label: "处置",
            content: treatment.length ? (
              <div className="md:ml-[10.5rem]">
                <ToothEntriesView entries={treatment} highlightRows />
              </div>
            ) : (
              <span className="text-muted-foreground">无处置</span>
            ),
          },
        ];
        if (expanded && r.advice) {
          fields.push({
            key: "advice",
            label: "医嘱",
            content: <span className="whitespace-pre-wrap">{r.advice}</span>,
            indent: true,
          });
        }
        if (r.remark) {
          fields.push({
            key: "remark",
            label: "备注",
            content: <span className="whitespace-pre-wrap">{r.remark}</span>,
            indent: true,
          });
        }
        if (expanded && r.images.length) {
          fields.push({
            key: "images",
            label: "相关影像",
            content: (
              <MedicalRecordRelatedImagesView
                images={r.images}
                visits={visits}
                onChanged={onImagesChanged}
              />
            ),
          });
        }
        return (
          <React.Fragment key={r.id}>
            <div className="flex flex-col gap-2 py-2">
              <div className="flex flex-col gap-2 md:flex-row md:flex-nowrap md:items-center md:justify-between">
                <div className="flex flex-wrap items-center gap-2 text-sm tabular-nums md:shrink-0 md:flex-nowrap md:whitespace-nowrap">
                  <time dateTime={r.visitDate} className="text-primary">
                    {recordDateLabel(r)}
                  </time>{" "}
                  {r.doctor ? (
                    <span className="text-muted-foreground">
                      医生:{r.doctor}
                    </span>
                  ) : null}
                  {r.nurse ? (
                    <span className="text-muted-foreground">
                      配台:{formatStaffNames(r.nurse)}
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-2 md:shrink-0 md:flex-nowrap">
                  {r.visitId != null && chargeByVisit.has(r.visitId) ? (
                    <ChargeSummary charge={chargeByVisit.get(r.visitId)!} />
                  ) : null}
                  {onEdit ? (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => onEdit(r)}
                    >
                      编辑
                    </Button>
                  ) : null}
                  {onDelete ? (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => onDelete(r)}
                    >
                      删除
                    </Button>
                  ) : null}
                </div>
              </div>
              <div className="flex flex-col">
                {fields.map((field, fieldIndex) => (
                  <React.Fragment key={field.key}>
                    <div className="grid grid-cols-1 items-start gap-2 py-2 first:pt-0 last:pb-0 md:grid-cols-[5rem_1fr]">
                      <span className="text-muted-foreground">
                        {field.label}
                      </span>
                      <div
                        className={
                          field.indent ? "min-w-0 md:ml-[21rem]" : "min-w-0"
                        }
                      >
                        {field.content}
                      </div>
                    </div>
                    {fieldIndex < fields.length - 1 ? <Separator /> : null}
                  </React.Fragment>
                ))}
              </div>
            </div>
            {index < rows.length - 1 ? <Separator /> : null}
          </React.Fragment>
        );
      })}
    </div>
  );
}

function RecordBody({
  record,
  expanded,
  openItems,
  followUps,
  visits,
  chargeByVisit,
  onWriteReturn,
  onToggleItem,
  onEditRecord,
  onDeleteRecord,
  onImagesChanged,
}: {
  record: MedicalRecord;
  expanded: boolean;
  openItems: Set<number>;
  followUps: Map<number, MedicalRecord[]>;
  visits: PatientVisit[];
  chargeByVisit: Map<number, VisitCharge>;
  onWriteReturn?: (planItemId: number) => void;
  onToggleItem: (planItemId: number) => void;
  onEditRecord?: (record: MedicalRecord) => void;
  onDeleteRecord?: (record: MedicalRecord) => void;
  onImagesChanged: () => void | Promise<void>;
}) {
  const firstType = record.type === "first" || record.type === "orthoFirst";
  const fields: MedicalRecordField[] = expanded
    ? MEDICAL_RECORD_FIELDS[record.type]
    : firstType
      ? ["treatmentPlan", "treatment", "advice", "remark"]
      : ["treatment", "advice", "remark"];
  const rows: { key: string; label: string; content: React.ReactNode }[] = [];
  const relatedRow =
    expanded && record.images.length
      ? {
          key: "relatedImages",
          label: "相关影像",
          content: (
            <MedicalRecordRelatedImagesView
              images={record.images}
              visits={visits}
              onChanged={onImagesChanged}
            />
          ),
        }
      : null;
  if (relatedRow && shouldInsertRelatedImages(record.type, null)) {
    rows.push(relatedRow);
  }
  for (const field of fields) {
    let content: React.ReactNode = null;
    if (field === "treatmentPlan" && firstType) {
      if (record.treatmentPlan.length) {
        content = (
          <ToothEntriesView
            entries={record.treatmentPlan}
            hideGroupTeethOnNarrow
            hideText
            renderExtra={(index) => {
              const item = record.treatmentPlan[index];
              return item.id != null ? (
                <PlanItemStatus
                  item={item}
                  open={openItems.has(item.id)}
                  ownHandled={item.lines.some(
                    (line) =>
                      line.id != null &&
                      record.completedPlanLineIds.includes(line.id),
                  )}
                  onWriteReturn={
                    onWriteReturn
                      ? () => onWriteReturn(item.id as number)
                      : undefined
                  }
                  onToggle={() => onToggleItem(item.id as number)}
                />
              ) : null;
            }}
            renderDetail={(index) => (
              <PlanQuoteView item={record.treatmentPlan[index]} />
            )}
            renderBelow={(index) => {
              const planItem = record.treatmentPlan[index];
              const id = planItem.id;
              const list = id != null ? followUps.get(id) : undefined;
              return id != null && openItems.has(id) && list?.length ? (
                <PlanFollowUps
                  planItemId={id}
                  planItems={record.treatmentPlan}
                  records={list}
                  expanded={expanded}
                  visits={visits}
                  chargeByVisit={chargeByVisit}
                  onEdit={onEditRecord}
                  onDelete={onDeleteRecord}
                  onImagesChanged={onImagesChanged}
                />
              ) : null;
            }}
          />
        );
      }
    } else if (isEntryField(field)) {
      if (record[field].length) {
        content = (
          <div className="md:ml-[10.5rem]">
            <ToothEntriesView
              entries={record[field]}
              highlightRows={field === "treatment"}
            />
          </div>
        );
      }
    } else if (record[field]) {
      content = (
        <span className="block whitespace-pre-wrap md:ml-[21rem]">
          {record[field]}
        </span>
      );
    }
    if (content) {
      rows.push({
        key: field,
        label: medicalRecordFieldLabel(field),
        content,
      });
    }
    if (relatedRow && shouldInsertRelatedImages(record.type, field)) {
      rows.push(relatedRow);
    }
  }
  return (
    <div className="flex flex-col">
      {rows.map((row, index) => (
        <React.Fragment key={row.key}>
          <div className="grid grid-cols-1 items-start gap-2 py-2 first:pt-0 last:pb-0 md:grid-cols-[5rem_1fr]">
            <span className="text-muted-foreground">{row.label}</span>
            <div className="min-w-0">{row.content}</div>
          </div>
          {index < rows.length - 1 ? <Separator /> : null}
        </React.Fragment>
      ))}
    </div>
  );
}

function recordCourseStatus(record: MedicalRecord) {
  return record.type === "first" || record.type === "orthoFirst"
    ? planCourseStatus(record.treatmentPlan)
    : "none";
}

function planProgress(record: MedicalRecord): string | null {
  const status = recordCourseStatus(record);
  if (status === "none") return null;
  if (status === "done") return "治疗完成";
  const { done, total } = planLineProgress(record.treatmentPlan);
  return `治疗进度${done}/${total}`;
}

function recordDateLabel(record: Pick<MedicalRecord, "visitDate">): string {
  return record.visitDate.replace(/-/g, "/");
}

export function PatientRecordsTab({
  patientId,
  patient,
  focusRecordId,
  focusVisitId = null,
  onEditingChange,
}: {
  patientId: number;
  patient: Pick<PatientDetail, "name" | "gender" | "birthday" | "chartNo">;
  focusRecordId: number | null;
  /** 从工作台「待写病历」进来时，直接为这次就诊新建病历 */
  focusVisitId?: number | null;
  onEditingChange: (editing: boolean) => void;
}) {
  const { me } = useAuth();
  const canViewCharge = can(me, "charge.view");
  const canEditCharge = can(me, "charge.edit");
  const canEditRecord = can(me, "record.edit");
  const [records, setRecords] = React.useState<MedicalRecord[]>([]);
  const [visits, setVisits] = React.useState<PatientVisit[]>([]);
  const [charges, setCharges] = React.useState<ChargeOrder[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [editing, setEditing] = React.useState<{
    record: MedicalRecord | null;
    plan: ReturnPlan | null;
    visitId?: number | null;
  } | null>(null);
  const [expanded, setExpanded] = React.useState<Set<number>>(
    () => new Set(focusRecordId != null ? [focusRecordId] : []),
  );
  const [openPlanItems, setOpenPlanItems] = React.useState<Set<number>>(
    () => new Set(),
  );
  const [deleting, setDeleting] = React.useState<MedicalRecord | null>(null);
  const [coursePaying, setCoursePaying] = React.useState<ChargeOrder | null>(
    null,
  );
  const [courseBusyId, setCourseBusyId] = React.useState<number | null>(null);
  const [syncing, setSyncing] = React.useState<MedicalRecord | null>(null);
  const heldDeleting = React.useRef(deleting);
  if (deleting) heldDeleting.current = deleting;
  const shownDeleting = deleting ?? heldDeleting.current;
  const deletingVisit =
    shownDeleting?.visitId != null
      ? visits.find((visit) => visit.id === shownDeleting.visitId)
      : undefined;
  const deletingHasCharge =
    deletingVisit != null &&
    (deletingVisit.chargeOrderIds.length > 0 ||
      (deletingVisit.paidAmount ?? 0) > 0);
  const deletingWillRemoveVisit =
    deletingVisit != null &&
    !deletingHasCharge &&
    !records.some(
      (record) =>
        record.id !== shownDeleting?.id && record.visitId === deletingVisit.id,
    ) &&
    !charges.some((order) => order.visitId === deletingVisit.id);

  const isEditing = editing != null;
  React.useEffect(() => {
    onEditingChange(isEditing);
    return () => onEditingChange(false);
  }, [isEditing, onEditingChange]);

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [r, v, c] = await Promise.all([
        api<MedicalRecord[]>("GET", `/medical-records?patientId=${patientId}`),
        api<PatientVisit[]>("GET", `/visits?patientId=${patientId}`),
        canViewCharge
          ? api<ChargesResponse>("GET", `/charges?patientId=${patientId}`)
          : Promise.resolve({ orders: [] as ChargeOrder[] }),
      ]);
      setRecords(r);
      setVisits(v);
      setCharges(c.orders);
      setCoursePaying((prev) =>
        prev ? (c.orders.find((order) => order.id === prev.id) ?? prev) : prev,
      );
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [patientId, canViewCharge]);

  React.useEffect(() => {
    void load();
  }, [load]);

  // 从工作台「待写病历」点进来：自动打开这次就诊的病历编辑器
  const openedFocusVisit = React.useRef(false);
  React.useEffect(() => {
    if (
      focusVisitId == null ||
      !canEditRecord ||
      openedFocusVisit.current ||
      loading
    ) {
      return;
    }
    const focusVisit = visits.find((v) => v.id === focusVisitId);
    if (!focusVisit) return;
    openedFocusVisit.current = true;
    if (findSameDayRecord(records, focusVisit.visitDate)) {
      toast.error(SAME_DAY_RECORD_MESSAGE);
      return;
    }
    setEditing({
      record: null,
      plan: null,
      visitId: focusVisitId,
    });
  }, [focusVisitId, canEditRecord, visits, records, loading]);

  const isFirstType = (r: MedicalRecord) =>
    r.type === "first" || r.type === "orthoFirst";
  const followUps = new Map<number, MedicalRecord[]>();
  for (const r of [...records].sort((a, b) =>
    `${b.visitDate} ${b.visitTime}`.localeCompare(
      `${a.visitDate} ${a.visitTime}`,
    ),
  )) {
    // 初诊自己的计划行关联不算复诊记录
    if (isFirstType(r)) continue;
    for (const planItemId of r.planItemIds) {
      const list = followUps.get(planItemId) ?? [];
      if (!list.some((item) => item.id === r.id)) list.push(r);
      followUps.set(planItemId, list);
    }
  }

  function followUpItemIds(record: MedicalRecord) {
    return record.treatmentPlan
      .map((i) => i.id)
      .filter((id): id is number => id != null && followUps.has(id));
  }

  function toggle(id: number) {
    const opening = !expanded.has(id);
    setExpanded((prev) => {
      const next = new Set(prev);
      if (opening) next.add(id);
      else next.delete(id);
      return next;
    });
    const record = records.find((r) => r.id === id);
    if (!record) return;
    setOpenPlanItems((prev) => {
      const next = new Set(prev);
      for (const itemId of followUpItemIds(record)) {
        if (opening) next.add(itemId);
        else next.delete(itemId);
      }
      return next;
    });
  }

  function togglePlanItem(id: number) {
    setOpenPlanItems((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const focusFollowUpsOpened = React.useRef(false);
  React.useEffect(() => {
    if (focusFollowUpsOpened.current || focusRecordId == null || loading) {
      return;
    }
    const rec = records.find((r) => r.id === focusRecordId);
    if (!rec) return;
    focusFollowUpsOpened.current = true;
    if (!isFirstType(rec) && rec.planItemIds.length) {
      const owners = records.filter((r) =>
        r.treatmentPlan.some(
          (i) => i.id != null && rec.planItemIds.includes(i.id),
        ),
      );
      setExpanded(new Set(owners.map((r) => r.id)));
      setOpenPlanItems(new Set(rec.planItemIds));
      return;
    }
    const linked = new Set<number>();
    for (const r of records) {
      if (isFirstType(r)) continue;
      for (const planItemId of r.planItemIds) linked.add(planItemId);
    }
    setOpenPlanItems(
      new Set(
        rec.treatmentPlan
          .map((i) => i.id)
          .filter((id): id is number => id != null && linked.has(id)),
      ),
    );
  }, [focusRecordId, loading, records]);

  async function confirmDelete() {
    if (!deleting) return;
    try {
      await api("DELETE", `/medical-records/${deleting.id}`);
      toast.success("已删除");
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setDeleting(null);
    }
  }

  async function generateCourseOrder(record: MedicalRecord) {
    setCourseBusyId(record.id);
    try {
      const result = await api<CourseChargeResult>(
        "POST",
        `/charges/courses/${record.id}`,
      );
      toast.success("已生成治疗收费单");
      if (result.unquotedCount > 0) {
        toast.message(`${result.unquotedCount}项治疗计划未报价，未计入收费单`);
      }
      await load();
      setCoursePaying(result.order);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setCourseBusyId(null);
    }
  }

  async function syncCourseOrder(record: MedicalRecord) {
    try {
      const result = await api<CourseChargeResult>(
        "POST",
        `/charges/courses/${record.id}/sync`,
      );
      toast.success("已按治疗计划更新收费单");
      if (result.unquotedCount > 0) {
        toast.message(`${result.unquotedCount}项治疗计划未报价，未计入收费单`);
      }
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSyncing(null);
    }
  }

  if (editing) {
    return (
      <MedicalRecordEditor
        patientId={patientId}
        record={editing.record}
        plan={editing.plan}
        visits={visits}
        records={records}
        initialVisitId={editing.visitId ?? null}
        courses={editing.visitId != null ? openCourses(records) : undefined}
        onCancel={() => setEditing(null)}
        onSaved={async () => {
          setEditing(null);
          await load();
        }}
      />
    );
  }

  const timeline = records.filter(
    (r) => isFirstType(r) || !r.planItemIds.length,
  );
  const chargeByVisit = new Map<number, VisitCharge>();
  for (const o of charges) {
    if (o.status === "void" || o.visitId == null || o.isCourse) {
      continue;
    }
    chargeByVisit.set(
      o.visitId,
      addCharges([chargeByVisit.get(o.visitId) ?? NO_CHARGE, o]),
    );
  }
  const courseOrderByRecord = new Map<number, ChargeOrder>();
  for (const o of charges) {
    if (o.isCourse && o.recordId != null && o.status !== "void") {
      courseOrderByRecord.set(o.recordId, o);
    }
  }
  const allExpanded =
    timeline.length > 0 && timeline.every((r) => expanded.has(r.id));

  function courseQuotedTotal(record: MedicalRecord): number {
    return sumMoney(
      record.treatmentPlan
        .map((item) => planItemAmount(item))
        .filter((v): v is number => v != null),
    );
  }

  function editRecord(r: MedicalRecord) {
    const first =
      !isFirstType(r) && r.planItemIds.length
        ? records.find((f) =>
            f.treatmentPlan.some((i) => i.id === r.planItemIds[0]),
          )
        : undefined;
    setEditing({
      record: r,
      plan: first
        ? {
            items: first.treatmentPlan,
            startItemId: null,
            doctor: first.doctor,
            returnType: returnTypeForFirst(first.type),
          }
        : null,
    });
  }

  return (
    <div className="flex flex-col gap-4 text-sm">
      <div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={!timeline.length}
            onClick={() => {
              if (allExpanded) {
                setExpanded(new Set());
                setOpenPlanItems(new Set());
                return;
              }
              setExpanded(new Set(timeline.map((r) => r.id)));
              const ids = new Set<number>();
              for (const r of timeline) {
                for (const itemId of followUpItemIds(r)) ids.add(itemId);
              }
              setOpenPlanItems(ids);
            }}
          >
            {allExpanded ? "全部收起" : "全部展开"}
          </Button>
          {canEditRecord ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => setEditing({ record: null, plan: null })}
            >
              <Plus className="size-3.5" />
              新建病历
            </Button>
          ) : null}
        </div>
      </div>
      <div className="relative flex flex-col gap-4">
        {!loading && !timeline.length ? (
          <div className="py-8 text-center text-muted-foreground">暂无病历</div>
        ) : null}
        <div className="flex flex-col">
          {timeline.map((record) => {
            const isOpen = expanded.has(record.id);
            const courseOrder = courseOrderByRecord.get(record.id) ?? null;
            const quotedTotal = isFirstType(record)
              ? courseQuotedTotal(record)
              : 0;
            return (
              <div
                key={record.id}
                className="grid grid-cols-[1fr] pb-4 last:pb-0"
              >
                <Card>
                  <CardContent className="flex flex-col gap-2">
                    <div className="flex flex-nowrap items-center gap-2 whitespace-nowrap">
                      <time
                        dateTime={record.visitDate}
                        className="text-sm font-medium text-primary tabular-nums"
                      >
                        {recordDateLabel(record)}
                      </time>{" "}
                      {record.doctor ? (
                        <span className="text-sm text-muted-foreground">
                          医生:{record.doctor}
                        </span>
                      ) : null}{" "}
                      <span className="text-sm font-medium">
                        {medicalRecordTypeLabel(record.type)}
                      </span>
                    </div>
                    <div className="flex flex-col gap-2 md:flex-row md:flex-nowrap md:items-center md:justify-between">
                      <div className="flex flex-wrap items-center gap-2 whitespace-normal md:shrink-0 md:flex-nowrap md:whitespace-nowrap">
                        {planProgress(record) ? (
                          <span className="flex h-5 items-center text-sm font-medium">
                            {planProgress(record)}
                          </span>
                        ) : null}
                        {record.nurse ? (
                          <span className="flex h-5 items-center text-muted-foreground">
                            配台:{formatStaffNames(record.nurse)}
                          </span>
                        ) : null}
                        {canViewCharge && courseOrder ? (
                          <CourseChargeSummary order={courseOrder} />
                        ) : null}
                        {canViewCharge && courseOrder?.planDirty ? (
                          <span className="flex h-5 items-center text-sm font-medium whitespace-nowrap text-amber-700">
                            计划已修改，待同步
                          </span>
                        ) : null}
                        {canViewCharge && !courseOrder && quotedTotal > 0 ? (
                          <span className="flex h-5 items-center text-muted-foreground tabular-nums">
                            治疗报价:{formatChargeAmount(quotedTotal)}
                          </span>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 md:shrink-0 md:flex-nowrap md:justify-end">
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => toggle(record.id)}
                        >
                          {isOpen ? "收起" : "展开"}
                        </Button>
                        {canViewCharge &&
                        isFirstType(record) &&
                        record.treatmentPlan.length > 0 ? (
                          courseOrder ? (
                            <>
                              <Button
                                type="button"
                                variant={
                                  canEditCharge && courseOrder.owed > 0
                                    ? "default"
                                    : "secondary"
                                }
                                onClick={() => setCoursePaying(courseOrder)}
                              >
                                {canEditCharge && courseOrder.owed > 0
                                  ? "收费"
                                  : "收费明细"}
                              </Button>
                              {canEditCharge ? (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  className="max-md:hidden"
                                  onClick={() => setSyncing(record)}
                                >
                                  同步计划
                                </Button>
                              ) : null}
                            </>
                          ) : canEditCharge ? (
                            <Button
                              type="button"
                              disabled={
                                quotedTotal <= 0 || courseBusyId === record.id
                              }
                              title={
                                quotedTotal <= 0
                                  ? "请先在治疗计划中填写报价"
                                  : undefined
                              }
                              onClick={() => void generateCourseOrder(record)}
                            >
                              {courseBusyId === record.id
                                ? "生成中…"
                                : quotedTotal <= 0
                                  ? "待报价"
                                  : "生成收费单"}
                            </Button>
                          ) : null
                        ) : null}
                        {isFirstType(record) ? (
                          <Button
                            type="button"
                            variant="secondary"
                            className="max-md:hidden"
                            onClick={() =>
                              printInitialMedicalRecord(
                                patient,
                                record,
                                courseOrder && courseOrder.status !== "void"
                                  ? {
                                      receivable: courseOrder.receivable,
                                      paid: courseOrder.paid,
                                      owed: courseOrder.owed,
                                    }
                                  : null,
                              )
                            }
                          >
                            打印
                          </Button>
                        ) : null}
                        {canEditRecord ? (
                          <>
                            <Button
                              type="button"
                              variant="secondary"
                              onClick={() => editRecord(record)}
                            >
                              编辑
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              onClick={() => setDeleting(record)}
                            >
                              删除
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </div>
                    <RecordBody
                      record={record}
                      expanded={isOpen}
                      openItems={openPlanItems}
                      followUps={followUps}
                      visits={visits}
                      chargeByVisit={chargeByVisit}
                      onImagesChanged={load}
                      onToggleItem={togglePlanItem}
                      onWriteReturn={
                        canEditRecord
                          ? (startItemId) => {
                              if (
                                findSameDayRecord(
                                  records,
                                  dayjs().format("YYYY-MM-DD"),
                                )
                              ) {
                                toast.error(SAME_DAY_RECORD_MESSAGE);
                                return;
                              }
                              setEditing({
                                record: null,
                                plan: {
                                  items: record.treatmentPlan,
                                  startItemId,
                                  doctor: record.doctor,
                                  returnType: returnTypeForFirst(record.type),
                                },
                              });
                            }
                          : undefined
                      }
                      onEditRecord={canEditRecord ? editRecord : undefined}
                      onDeleteRecord={canEditRecord ? setDeleting : undefined}
                    />
                  </CardContent>
                </Card>
              </div>
            );
          })}
        </div>
        {loading ? (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/50">
            <Spinner className="size-8 opacity-60" />
          </div>
        ) : null}
      </div>

      <AlertDialog
        open={deleting != null}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除</AlertDialogTitle>
            <AlertDialogDescription>
              确定删除{shownDeleting?.visitDate}的
              {shownDeleting ? medicalRecordTypeLabel(shownDeleting.type) : ""}
              吗？
              {deletingHasCharge
                ? "该就诊已关联收费，请先处理相关收费后再删除病历。"
                : deletingWillRemoveVisit
                  ? "删除后，关联的就诊记录和预约也会一并删除。"
                  : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirmDelete()}>
              确定
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={syncing != null}
        onOpenChange={(open) => {
          if (!open) setSyncing(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>同步治疗计划</AlertDialogTitle>
            <AlertDialogDescription>
              将按当前治疗计划重算收费单的明细和总价，已收金额不变。确定同步吗？
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => syncing && void syncCourseOrder(syncing)}
            >
              确定
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ChargePaymentDialog
        open={coursePaying != null}
        onOpenChange={(open) => {
          if (!open) setCoursePaying(null);
        }}
        order={coursePaying}
        visits={visits}
        canEdit={canEditCharge}
        onSaved={load}
      />
    </div>
  );
}
