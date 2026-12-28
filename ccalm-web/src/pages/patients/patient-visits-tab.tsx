import * as React from "react";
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
import { Spinner } from "@/components/ui/spinner";
import { StatusText } from "@/components/ui/status-text";
import {
  Timeline,
  TimelineContent,
  TimelineDescription,
  TimelineIndicator,
  TimelineItem,
  TimelineTime,
  TimelineTitle,
} from "@/components/ui/timeline";
import { api } from "@/lib/api";
import { formatChargeAmount } from "@/lib/charges/charge-calc";
import { errorMessage } from "@/lib/errorMessage";
import { can } from "@/lib/permissions";
import { useAuth } from "@/lib/use-auth";
import {
  visitKindLabel,
  visitDisplayStatusLabel,
  visitTimeRange,
} from "@/lib/visits/visit-options";
import { formatStaffNames } from "@/lib/staff-names";
import type { PatientTab, PatientVisit } from "./patient-detail-types";
import { VisitTimeDialog } from "./visit-time-dialog";

export function PatientVisitsTab({
  patientId,
  onOpenTab,
}: {
  patientId: number;
  onOpenTab: (tab: PatientTab, recordId?: number) => void;
}) {
  const { me } = useAuth();
  const canViewRecord = can(me, "record.view");
  const [visits, setVisits] = React.useState<PatientVisit[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [deleting, setDeleting] = React.useState<PatientVisit | null>(null);
  const [editing, setEditing] = React.useState<PatientVisit | null>(null);
  const heldDeleting = React.useRef(deleting);
  if (deleting) heldDeleting.current = deleting;
  const shownDeleting = deleting ?? heldDeleting.current;

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      setVisits(
        await api<PatientVisit[]>("GET", `/visits?patientId=${patientId}`),
      );
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [patientId]);

  React.useEffect(() => {
    void load();
  }, [load]);

  async function confirmDelete() {
    if (!deleting) return;
    try {
      await api("DELETE", `/visits/${deleting.id}`);
      toast.success("已删除");
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setDeleting(null);
    }
  }

  return (
    <Card>
      <CardContent className="relative">
        {!loading && !visits.length ? (
          <div className="py-8 text-center text-muted-foreground">
            暂无就诊记录
          </div>
        ) : null}
        <Timeline className="gap-y-0">
          {visits.map((v) => (
            <TimelineItem key={v.id} className="items-stretch">
              <TimelineTime className="w-24 items-start py-4 font-medium">
                {v.visitDate}
              </TimelineTime>
              <TimelineIndicator />
              <TimelineContent className="flex-1 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <TimelineTitle className="flex flex-wrap items-center gap-2">
                    <span className="tabular-nums">
                      {visitTimeRange(v.startTime, v.endTime)}
                    </span>
                    <span>{visitKindLabel(v.kind)}</span>
                    <StatusText
                      tone={
                        v.status === "completed"
                          ? "primary"
                          : v.status === "booked" && v.appointmentId != null
                            ? "warning"
                            : "muted"
                      }
                    >
                      {visitDisplayStatusLabel(
                        v.status,
                        v.appointmentId != null,
                      )}
                    </StatusText>
                  </TimelineTitle>
                  <div className="flex flex-wrap items-center gap-2">
                    {canViewRecord && v.medicalRecordIds.length ? (
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() =>
                          onOpenTab("records", v.medicalRecordIds[0])
                        }
                      >
                        电子病历
                      </Button>
                    ) : null}
                    {v.receivable != null ? (
                      <span className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground tabular-nums">
                        <span>应收{formatChargeAmount(v.receivable)}</span>
                        <span>已收{formatChargeAmount(v.coursePaid ?? 0)}</span>
                        <span
                          className={
                            (v.owed ?? 0) > 0
                              ? "text-destructive"
                              : "text-primary"
                          }
                        >
                          欠费{formatChargeAmount(v.owed ?? 0)}
                        </span>
                      </span>
                    ) : v.paidAmount ? (
                      <span className="text-sm text-muted-foreground tabular-nums">
                        已收{formatChargeAmount(v.paidAmount)}
                      </span>
                    ) : null}

                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setEditing(v)}
                    >
                      编辑
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setDeleting(v)}
                    >
                      删除
                    </Button>
                  </div>
                </div>
                <TimelineDescription className="flex flex-col gap-1">
                  {v.doctor ? <span>医生：{v.doctor}</span> : null}
                  {v.nurse ? (
                    <span>配台：{formatStaffNames(v.nurse)}</span>
                  ) : null}
                  {v.remark ? <span>备注：{v.remark}</span> : null}
                </TimelineDescription>
              </TimelineContent>
            </TimelineItem>
          ))}
        </Timeline>
        {loading ? (
          <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/50">
            <Spinner className="size-8 opacity-60" />
          </div>
        ) : null}
      </CardContent>

      <VisitTimeDialog
        open={editing != null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        visit={editing}
        onSaved={load}
      />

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
              {shownDeleting?.appointmentId != null
                ? `删除${shownDeleting?.visitDate}的就诊记录会同时删除对应预约，确认吗？`
                : `确定删除${shownDeleting?.visitDate}的就诊记录吗？`}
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
    </Card>
  );
}
