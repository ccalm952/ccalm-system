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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/api";
import { formatChargeAmount, sumMoney } from "@/lib/charges/charge-calc";
import { errorMessage } from "@/lib/errorMessage";
import {
  isEntryField,
  medicalRecordFieldLabel,
  MEDICAL_RECORD_FIELDS,
  type MedicalRecordField,
  medicalRecordTypeLabel,
  returnTypeForFirst,
  planCourseStatus,
  planItemAmount,
  planLineProgress,
  type PlanItem,
  type ToothEntry,
  shouldInsertRelatedImages,
} from "@/lib/medical-records/record-types";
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
        {prefix}应收：{formatChargeAmount(charge.receivable)}
      </span>
      {charge.owed > 0 ? (
        <span className="text-destructive">
          欠费：{formatChargeAmount(charge.owed)}
        </span>
      ) : null}
    </span>
  );
}

function CourseChargeSummary({ order }: { order: ChargeOrder }) {
  return (
    <span className="flex h-8 flex-wrap items-center gap-3 text-muted-foreground tabular-nums">
      <span>治疗应收：{formatChargeAmount(order.receivable)}</span>
      <span>已收：{formatChargeAmount(order.paid)}</span>
      {order.status === "void" ? (
        <span className="text-destructive">已作废</span>
      ) : order.owed > 0 ? (
        <span className="text-destructive">
          欠费：{formatChargeAmount(order.owed)}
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
  onWriteReturn: () => void;
  onToggle: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2 md:gap-3">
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
            已复诊 {item.followUpCount} 次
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
        <Badge variant="secondary" className="h-auto text-sm">
          已完成 {item.doneDate}
        </Badge>
      ) : (
        <Button type="button" variant="outline" onClick={onWriteReturn}>
          写复诊
        </Button>
      )}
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
  onEdit: (record: MedicalRecord) => void;
  onDelete: (record: MedicalRecord) => void;
  onImagesChanged: () => void | Promise<void>;
}) {
  // records 已是 planLinks 挂到本行的复诊；处置牙位打分只用于挑展示内容。
  // 对不上时仍展示整次复诊，避免「已复诊 N 次」点开是空的。
  const rows = records.map((r) => {
    const matched = treatmentForPlanItem(r.treatment, planItemId, planItems);
    return {
      record: r,
      treatment: matched.length || !r.treatment.length ? matched : r.treatment,
      completedCount: r.planLinks.filter(
        (l) => l.planItemId === planItemId && l.completes,
      ).length,
    };
  });
  if (!rows.length) return null;
  return (
    <div className="flex flex-col divide-y rounded-lg bg-muted/50 px-4">
      {rows.map(({ record: r, treatment, completedCount }) => (
        <div
          key={r.id}
          className="flex flex-col gap-3 py-3 md:grid md:grid-cols-[6rem_1fr_auto_auto_auto] md:items-center md:gap-4"
        >
          <div className="text-primary tabular-nums">
            <div>{r.visitDate}</div>
            {r.doctor ? (
              <div className="text-muted-foreground">医生：{r.doctor}</div>
            ) : null}
            {r.nurse ? (
              <div className="text-muted-foreground">
                配台：{formatStaffNames(r.nurse)}
              </div>
            ) : null}
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            {treatment.length ? (
              <ToothEntriesView entries={treatment} />
            ) : (
              <span className="text-muted-foreground">无处置</span>
            )}
            {expanded && r.advice ? (
              <div className="whitespace-pre-wrap">
                <span className="text-muted-foreground">医嘱：</span>
                {r.advice}
              </div>
            ) : null}
            {r.remark ? (
              <div className="whitespace-pre-wrap">
                <span className="text-muted-foreground">备注：</span>
                {r.remark}
              </div>
            ) : null}
            {expanded && r.images.length ? (
              <div className="flex flex-col gap-2">
                <span className="text-muted-foreground">相关影像</span>
                <MedicalRecordRelatedImagesView
                  images={r.images}
                  visits={visits}
                  onChanged={onImagesChanged}
                />
              </div>
            ) : null}
          </div>
          {completedCount ? (
            <Badge variant="secondary" className="h-auto text-sm">
              完成 {completedCount} 行
            </Badge>
          ) : (
            <span className="hidden md:block" />
          )}
          {r.visitId != null && chargeByVisit.has(r.visitId) ? (
            <ChargeSummary charge={chargeByVisit.get(r.visitId)!} />
          ) : (
            <span className="hidden md:block" />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="secondary" onClick={() => onEdit(r)}>
              编辑
            </Button>
            <Button
              type="button"
              variant="secondary"
              onClick={() => onDelete(r)}
            >
              删除
            </Button>
          </div>
        </div>
      ))}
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
  onWriteReturn: (planItemId: number) => void;
  onToggleItem: (planItemId: number) => void;
  onEditRecord: (record: MedicalRecord) => void;
  onDeleteRecord: (record: MedicalRecord) => void;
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
            hideText
            renderExtra={(index) => {
              const item = record.treatmentPlan[index];
              return item.id != null ? (
                <PlanItemStatus
                  item={item}
                  open={openItems.has(item.id)}
                  ownHandled={record.planLinks.some(
                    (l) => l.planItemId === item.id,
                  )}
                  onWriteReturn={() => onWriteReturn(item.id as number)}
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
        content = <ToothEntriesView entries={record[field]} />;
      }
    } else if (record[field]) {
      content = <span className="whitespace-pre-wrap">{record[field]}</span>;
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
    <div className="flex flex-col divide-y">
      {rows.map((row) => (
        <div
          key={row.key}
          className="grid grid-cols-1 items-start gap-1 py-3 first:pt-0 last:pb-0 md:grid-cols-[5rem_1fr] md:gap-2"
        >
          <span className="text-muted-foreground">{row.label}</span>
          <div className="min-w-0">{row.content}</div>
        </div>
      ))}
    </div>
  );
}

function recordCourseStatus(record: MedicalRecord) {
  return record.type === "first" || record.type === "orthoFirst"
    ? planCourseStatus(record.treatmentPlan, record.planStoppedAt)
    : "none";
}

function planProgress(record: MedicalRecord): string | null {
  const status = recordCourseStatus(record);
  if (status === "none") return null;
  if (status === "done") return "治疗完成";
  const { done, total } = planLineProgress(record.treatmentPlan);
  const progress = `治疗进度 ${done}/${total}`;
  return status === "stopped"
    ? `治疗终止 ${record.planStoppedAt} / ${progress}`
    : progress;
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
  const [stopping, setStopping] = React.useState<MedicalRecord | null>(null);
  const [coursePaying, setCoursePaying] = React.useState<ChargeOrder | null>(
    null,
  );
  const [courseBusyId, setCourseBusyId] = React.useState<number | null>(null);
  const [syncing, setSyncing] = React.useState<MedicalRecord | null>(null);
  const heldDeleting = React.useRef(deleting);
  if (deleting) heldDeleting.current = deleting;
  const shownDeleting = deleting ?? heldDeleting.current;
  const heldStopping = React.useRef(stopping);
  if (stopping) heldStopping.current = stopping;
  const shownStopping = stopping ?? heldStopping.current;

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
        api<ChargesResponse>("GET", `/charges?patientId=${patientId}`),
      ]);
      setRecords(r);
      setVisits(v);
      setCharges(c.orders);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  // 从工作台「待写病历」点进来：自动打开这次就诊的病历编辑器
  const openedFocusVisit = React.useRef(false);
  React.useEffect(() => {
    if (focusVisitId == null || openedFocusVisit.current) return;
    if (!visits.some((v) => v.id === focusVisitId)) return;
    openedFocusVisit.current = true;
    setEditing({ record: null, plan: null, visitId: focusVisitId });
  }, [focusVisitId, visits]);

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
    for (const l of r.planLinks) {
      const list = followUps.get(l.planItemId) ?? [];
      if (!list.some((item) => item.id === r.id)) list.push(r);
      followUps.set(l.planItemId, list);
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
    const linked = new Set<number>();
    for (const r of records) {
      if (isFirstType(r)) continue;
      for (const l of r.planLinks) linked.add(l.planItemId);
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

  async function setPlanStopped(record: MedicalRecord, stopped: boolean) {
    try {
      await api("PUT", `/medical-records/${record.id}/plan-stopped`, {
        stopped,
      });
      toast.success(stopped ? "已终止治疗" : "已恢复治疗");
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setStopping(null);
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
        toast.message(`${result.unquotedCount} 项治疗计划未报价，未计入收费单`);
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
        toast.message(`${result.unquotedCount} 项治疗计划未报价，未计入收费单`);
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
        initialVisitId={editing.visitId ?? null}
        onCancel={() => setEditing(null)}
        onSaved={async () => {
          setEditing(null);
          await load();
        }}
      />
    );
  }

  const timeline = records.filter((r) => isFirstType(r) || !r.planLinks.length);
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
  const courseOrderByVisit = new Map<number, ChargeOrder>();
  for (const o of charges) {
    if (o.isCourse && o.visitId != null) courseOrderByVisit.set(o.visitId, o);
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
      !isFirstType(r) && r.planLinks.length
        ? records.find((f) =>
            f.treatmentPlan.some((i) => i.id === r.planLinks[0].planItemId),
          )
        : undefined;
    setEditing({
      record: r,
      plan: first
        ? {
            items: first.treatmentPlan,
            startItemId: null,
            doctor: first.doctor,
            returnType: r.type === "orthoReturn" ? "orthoReturn" : "return",
          }
        : null,
    });
  }

  return (
    <Card>
      <CardHeader className="space-y-0">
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
          <Button
            type="button"
            variant="outline"
            onClick={() => setEditing({ record: null, plan: null })}
          >
            <Plus className="size-3.5" />
            新建病历
          </Button>
        </div>
      </CardHeader>
      <CardContent className="relative flex flex-col gap-4 overflow-x-auto">
        {!loading && !timeline.length ? (
          <div className="py-8 text-center text-muted-foreground">暂无病历</div>
        ) : null}
        <div className="flex flex-col md:min-w-[56rem] print:min-w-0">
          {timeline.map((record) => {
            const isOpen = expanded.has(record.id);
            const courseOrder =
              record.visitId != null
                ? (courseOrderByVisit.get(record.visitId) ?? null)
                : null;
            const quotedTotal = isFirstType(record)
              ? courseQuotedTotal(record)
              : 0;
            return (
              <div
                key={record.id}
                className="flex flex-col md:grid md:grid-cols-[7rem_1fr]"
              >
                <div className="flex items-baseline gap-2 pb-2 text-primary tabular-nums md:relative md:border-r md:pt-[17px] md:pr-5 md:pb-0 md:text-right">
                  <div className="flex flex-row gap-2 md:h-8 md:flex-col md:justify-center md:gap-0">
                    <div>{record.visitDate}</div>
                    <div>{record.visitTime}</div>
                  </div>
                  <span className="absolute top-[27px] -right-[6.5px] hidden size-3 rounded-full border-2 border-primary bg-background md:block" />
                </div>
                <div className="min-w-0 pb-4 md:pl-5">
                  <div className="flex flex-col gap-3 rounded-lg border p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-3">
                        <Badge variant="secondary" className="h-8 px-3 text-sm">
                          {medicalRecordTypeLabel(record.type)}
                        </Badge>
                        {planProgress(record) ? (
                          <Badge variant="outline" className="h-8 px-3 text-sm">
                            {planProgress(record)}
                          </Badge>
                        ) : null}
                        {record.doctor ? (
                          <span className="flex h-8 items-center text-muted-foreground">
                            医生：{record.doctor}
                          </span>
                        ) : null}
                        {record.nurse ? (
                          <span className="flex h-8 items-center text-muted-foreground">
                            配台：{formatStaffNames(record.nurse)}
                          </span>
                        ) : null}
                        {courseOrder ? (
                          <CourseChargeSummary order={courseOrder} />
                        ) : null}
                        {!courseOrder && quotedTotal > 0 ? (
                          <span className="flex h-8 items-center text-muted-foreground tabular-nums">
                            治疗报价：{formatChargeAmount(quotedTotal)}
                          </span>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => toggle(record.id)}
                        >
                          {isOpen ? "收起" : "展开详情"}
                        </Button>
                        {isFirstType(record) &&
                        record.treatmentPlan.length > 0 ? (
                          courseOrder ? (
                            <>
                              <Button
                                type="button"
                                variant={
                                  courseOrder.owed > 0 &&
                                  courseOrder.status !== "void"
                                    ? "default"
                                    : "secondary"
                                }
                                onClick={() => setCoursePaying(courseOrder)}
                              >
                                {courseOrder.owed > 0 &&
                                courseOrder.status !== "void"
                                  ? "收款"
                                  : "收款记录"}
                              </Button>
                              {courseOrder.status !== "void" ? (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  onClick={() => setSyncing(record)}
                                >
                                  同步计划
                                </Button>
                              ) : null}
                            </>
                          ) : (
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
                          )
                        ) : null}
                        {recordCourseStatus(record) === "pending" ? (
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setStopping(record)}
                          >
                            终止治疗
                          </Button>
                        ) : null}
                        {recordCourseStatus(record) === "stopped" ? (
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => void setPlanStopped(record, false)}
                          >
                            恢复治疗
                          </Button>
                        ) : null}
                        {isFirstType(record) ? (
                          <Button
                            type="button"
                            variant="secondary"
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
                      onWriteReturn={(startItemId) =>
                        setEditing({
                          record: null,
                          plan: {
                            items: record.treatmentPlan,
                            startItemId,
                            doctor: record.doctor,
                            returnType: returnTypeForFirst(record.type),
                          },
                        })
                      }
                      onEditRecord={editRecord}
                      onDeleteRecord={setDeleting}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {loading ? (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/50">
            <Spinner className="size-8 opacity-60" />
          </div>
        ) : null}
      </CardContent>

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
              确定删除 {shownDeleting?.visitDate} 的
              {shownDeleting ? medicalRecordTypeLabel(shownDeleting.type) : ""}
              吗？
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
        open={stopping != null}
        onOpenChange={(open) => {
          if (!open) setStopping(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>终止治疗</AlertDialogTitle>
            <AlertDialogDescription>
              确定终止 {shownStopping?.visitDate}{" "}
              初诊的治疗吗？终止后不再出现在工作台待完成治疗中，可随时恢复。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => stopping && void setPlanStopped(stopping, true)}
            >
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
        onSaved={load}
      />
    </Card>
  );
}
