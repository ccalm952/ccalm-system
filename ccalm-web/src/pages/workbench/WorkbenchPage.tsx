import * as React from "react";
import dayjs from "dayjs";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CompleteFollowUpDialog } from "@/components/follow-ups/complete-follow-up-dialog";
import { ReturnLabCaseDialog } from "@/components/lab-cases/return-lab-case-dialog";
import { ToothPositionField } from "@/components/tooth-chart/tooth-chart";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ROUTES } from "@/config/routes";
import { api } from "@/lib/api";
import { errorMessage } from "@/lib/errorMessage";
import { can } from "@/lib/permissions";
import { useAuth } from "@/lib/use-auth";
import { followUpTypeLabel, type FollowUpType } from "@/lib/follow-ups/options";
import type { FollowUp as FollowUpTask } from "@/lib/follow-ups/types";
import {
  formatDaysSinceSent,
  type LabCaseStatus,
} from "@/lib/lab-cases/options";
import type { LabCase } from "@/lib/lab-cases/types";
import {
  orthodonticsCategoryLabel,
  type OrthodonticsCategory,
} from "@/lib/orthodontics/categories";
import {
  visitKindLabel,
  visitDisplayStatusLabel,
  visitTimeRange,
  type VisitKind,
  type VisitStatus,
} from "@/lib/visits/visit-options";
import type { MedicalRecordType } from "@/lib/medical-records/record-types";

type TodayVisit = {
  key: string;
  kind: "clinic" | "implant" | "orthodontics";
  patientId: number;
  name: string;
  phone: string;
  chartNo: string;
  detail: string;
  startTime?: string;
  endTime?: string;
  status?: VisitStatus;
  /** 种植牙位（FDI 原文），内容列用十字展示 */
  teeth?: string[];
  doctor: string;
};

const TODAY_KIND_LABELS: Record<TodayVisit["kind"], string> = {
  clinic: "门诊",
  implant: "种植",
  orthodontics: "正畸",
};

/** 正畸就诊的「内容」取病历类型；visited 表示正畸名单点过「就诊」但还没写病历 */
const ORTHO_RECORD_LABELS: Record<string, string> = {
  first: "初诊",
  return: "复诊",
  orthoFirst: "正畸初诊",
  orthoReturn: "正畸复诊",
  visited: "已就诊",
};

function todayVisitDetail(v: TodayVisit): string {
  if (v.kind === "orthodontics") {
    const label = ORTHO_RECORD_LABELS[v.detail] ?? v.detail;
    return [
      visitTimeRange(v.startTime ?? "", v.endTime ?? ""),
      label,
      // 「已就诊」本身就是状态，不再重复显示「已到店」
      v.detail !== "visited" && v.status
        ? visitDisplayStatusLabel(v.status)
        : "",
    ]
      .filter(Boolean)
      .join(" ");
  }
  if (v.kind === "clinic") {
    return [
      visitTimeRange(v.startTime ?? "", v.endTime ?? ""),
      visitKindLabel(v.detail as VisitKind),
      v.status ? visitDisplayStatusLabel(v.status) : "",
    ]
      .filter(Boolean)
      .join(" ");
  }
  return v.detail;
}

type FollowUp = {
  id: number;
  patientId: number;
  name: string;
  phone: string;
  chartNo: string;
  category: OrthodonticsCategory;
  applianceModel: string;
  lastVisitDate: string | null;
  daysSinceLastVisit: number | null;
  doctor: string;
};

type PendingCourse = {
  recordId: number;
  patientId: number;
  name: string;
  phone: string;
  chartNo: string;
  type: MedicalRecordType;
  firstVisitDate: string;
  doneCount: number;
  totalCount: number;
  pendingItems: { teeth: string; text: string }[];
  lastVisitDate: string;
  daysSinceLastVisit: number | null;
  doctor: string;
};

type PendingRecordVisit = {
  id: number;
  patientId: number;
  name: string;
  phone: string;
  chartNo: string;
  visitDate: string;
  startTime: string;
  kind: VisitKind;
  doctor: string;
};

type Overview = {
  date: string;
  todayVisits: TodayVisit[];
  pendingRecordVisits: PendingRecordVisit[];
  followUps: FollowUp[];
  pendingCourses: PendingCourse[];
  followUpTasks: FollowUpTask[];
  labCases: LabCase[];
  labCaseCounts: {
    pendingSend: number;
    inLab: number;
    pendingTryAbutment: number;
    pendingTryCoping: number;
    pendingSeat: number;
  };
};

type ListTab =
  "today" | "pendingRecord" | "followUp" | "pendingCourse" | "labCase";

type FollowUpKind = "task" | "ortho";
type CourseKind = "regular" | "ortho";

type LabCaseStatusFilter = Extract<
  LabCaseStatus,
  | "pending_send"
  | "in_lab"
  | "pending_try_abutment"
  | "pending_try_coping"
  | "pending_seat"
>;

type LabCaseFilter = LabCaseStatusFilter | "all";

const FOLLOW_UP_KIND_OPTIONS: { value: FollowUpKind; label: string }[] = [
  { value: "task", label: "待随访" },
  { value: "ortho", label: "正畸待随访" },
];

const COURSE_KIND_OPTIONS: { value: CourseKind; label: string }[] = [
  { value: "regular", label: "待完成治疗" },
  { value: "ortho", label: "正畸待完成治疗" },
];

function StatItem({
  label,
  value,
  onClick,
}: {
  label: string;
  value: number;
  onClick?: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      className="h-auto flex-col items-start gap-1 px-3 py-2"
      onClick={onClick}
    >
      <span className="text-2xl font-medium">{value}</span>
      <span className="text-muted-foreground">{label}</span>
    </Button>
  );
}

function TableFilterSelect<T extends string>({
  value,
  onValueChange,
  options,
  className,
}: {
  value: T;
  onValueChange: (value: T) => void;
  options: { value: T; label: string }[];
  className?: string;
}) {
  return (
    <Select
      items={options}
      value={value}
      onValueChange={(next: T | null) => {
        if (next) onValueChange(next);
      }}
    >
      <SelectTrigger className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}

function TeethCell({ teeth }: { teeth: string }) {
  if (!teeth.trim()) return null;
  return (
    <span className="flex items-center justify-center">
      <ToothPositionField
        large
        readOnly
        value={teeth}
        onValueChange={() => {}}
      />
    </span>
  );
}
function PatientLink({
  id,
  name,
  to = ROUTES.patients.detail(id),
}: {
  id: number;
  name: string;
  to?: string;
}) {
  return (
    <Button variant="link" nativeButton={false} render={<Link to={to} />}>
      {name}
    </Button>
  );
}

function PendingCourseTable({
  courses,
  emptyText,
}: {
  courses: PendingCourse[];
  emptyText: string;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>姓名</TableHead>
          <TableHead>手机</TableHead>
          <TableHead>病历号</TableHead>
          <TableHead>初诊日期</TableHead>
          <TableHead>进度</TableHead>
          <TableHead>牙位</TableHead>
          <TableHead>待完成计划</TableHead>
          <TableHead>上次就诊</TableHead>
          <TableHead>距离上次就诊</TableHead>
          <TableHead>医生</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {courses.length === 0 ? (
          <TableRow>
            <TableCell colSpan={10} className="text-muted-foreground">
              {emptyText}
            </TableCell>
          </TableRow>
        ) : (
          courses.flatMap((c) => {
            const span = c.pendingItems.length;
            return c.pendingItems.map((item, index) => (
              <TableRow key={`${c.recordId}-${index}`}>
                {index === 0 ? (
                  <>
                    <TableCell rowSpan={span}>
                      <PatientLink
                        id={c.patientId}
                        name={c.name}
                        to={`${ROUTES.patients.detail(c.patientId)}?tab=records&record=${c.recordId}`}
                      />
                    </TableCell>
                    <TableCell rowSpan={span}>{c.phone}</TableCell>
                    <TableCell rowSpan={span}>{c.chartNo}</TableCell>
                    <TableCell rowSpan={span}>{c.firstVisitDate}</TableCell>
                    <TableCell rowSpan={span}>
                      {c.doneCount}/{c.totalCount}
                    </TableCell>
                  </>
                ) : null}
                <TableCell className="overflow-hidden p-0">
                  <TeethCell teeth={item.teeth} />
                </TableCell>
                <TableCell>{item.text}</TableCell>
                {index === 0 ? (
                  <>
                    <TableCell rowSpan={span}>{c.lastVisitDate}</TableCell>
                    <TableCell rowSpan={span}>
                      {c.daysSinceLastVisit}天
                    </TableCell>
                    <TableCell rowSpan={span}>{c.doctor}</TableCell>
                  </>
                ) : null}
              </TableRow>
            ));
          })
        )}
      </TableBody>
    </Table>
  );
}

export function WorkbenchPage() {
  const { me } = useAuth();
  const canEditRecord = can(me, "record.edit");
  const [data, setData] = React.useState<Overview | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [tab, setTab] = React.useState<ListTab>("today");
  const [followUpKind, setFollowUpKind] = React.useState<FollowUpKind>("task");
  const [courseKind, setCourseKind] = React.useState<CourseKind>("regular");
  const [completing, setCompleting] = React.useState<FollowUpTask | null>(null);
  const [labStatusFilter, setLabStatusFilter] =
    React.useState<LabCaseFilter>("all");
  const [labActingId, setLabActingId] = React.useState<number | null>(null);
  const [returning, setReturning] = React.useState<LabCase | null>(null);

  const load = React.useCallback(async () => {
    try {
      const res = await api<Overview>("GET", "/workbench");
      setData(res);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    void load();
  }, [load]);

  const todayVisits = data?.todayVisits ?? [];
  const pendingRecordVisits = data?.pendingRecordVisits ?? [];
  const followUps = data?.followUps ?? [];
  const pendingCourses = data?.pendingCourses ?? [];
  const pendingRegularCourses = pendingCourses.filter(
    (c) => c.type === "first",
  );
  const pendingOrthoCourses = pendingCourses.filter(
    (c) => c.type === "orthoFirst",
  );
  const followUpTasks = data?.followUpTasks ?? [];
  const labCases = data?.labCases ?? [];
  const LAB_FILTER_OPTIONS: { value: LabCaseFilter; label: string }[] = [
    { value: "all", label: "全部" },
    { value: "pending_send", label: "待送工" },
    { value: "in_lab", label: "制作中" },
    { value: "pending_try_abutment", label: "待试基台" },
    { value: "pending_try_coping", label: "待试内冠" },
    { value: "pending_seat", label: "待戴入" },
  ];
  const visibleLabCases =
    labStatusFilter === "all"
      ? labCases
      : labCases.filter((c) => c.status === labStatusFilter);
  const visibleCourses =
    courseKind === "regular" ? pendingRegularCourses : pendingOrthoCourses;

  function showLabCases() {
    setLabStatusFilter("all");
    setTab("labCase");
  }

  async function actLabCase(id: number, action: "send" | "rework" | "cancel") {
    setLabActingId(id);
    try {
      await api("POST", `/lab-cases/${id}/${action}`, {});
      toast.success(
        action === "send"
          ? "已送工"
          : action === "rework"
            ? "已返工"
            : "已取消",
      );
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setLabActingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-4 p-4 md:p-6">
      <Card>
        <CardHeader>
          <CardTitle>今日任务</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          <StatItem
            label="今日就诊"
            value={todayVisits.length}
            onClick={() => setTab("today")}
          />
          <StatItem
            label="待随访"
            value={followUpTasks.length + followUps.length}
            onClick={() => setTab("followUp")}
          />
          <StatItem
            label="待完成治疗"
            value={pendingCourses.length}
            onClick={() => setTab("pendingCourse")}
          />
          <StatItem
            label="待写病历"
            value={pendingRecordVisits.length}
            onClick={() => setTab("pendingRecord")}
          />
          <StatItem
            label="加工件"
            value={labCases.length}
            onClick={() => showLabCases()}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="space-y-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {tab === "followUp" ? (
                <TableFilterSelect
                  value={followUpKind}
                  onValueChange={setFollowUpKind}
                  options={FOLLOW_UP_KIND_OPTIONS}
                  className="w-36"
                />
              ) : null}
              {tab === "pendingCourse" ? (
                <TableFilterSelect
                  value={courseKind}
                  onValueChange={setCourseKind}
                  options={COURSE_KIND_OPTIONS}
                  className="w-44"
                />
              ) : null}
              {tab === "labCase" ? (
                <TableFilterSelect
                  value={labStatusFilter}
                  onValueChange={setLabStatusFilter}
                  options={LAB_FILTER_OPTIONS}
                  className="w-32"
                />
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              {tab === "followUp" && followUpKind === "task" ? (
                <Button
                  variant="outline"
                  nativeButton={false}
                  render={<Link to={ROUTES.followUps.root} />}
                >
                  查看全部随访
                </Button>
              ) : null}
              <span className="text-muted-foreground">
                {dayjs(data?.date).format("YYYY-MM-DD")}
              </span>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="relative">
            <ScrollArea
              key={tab}
              className="w-full max-w-full [&_[data-slot=table-container]]:w-auto [&_[data-slot=table-container]]:overflow-x-visible"
            >
              {tab === "today" ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>姓名</TableHead>
                      <TableHead>手机</TableHead>
                      <TableHead>病历号</TableHead>
                      <TableHead>类型</TableHead>
                      <TableHead>内容</TableHead>
                      <TableHead>医生</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="[&_tr:nth-child(odd)]:bg-muted/30">
                    {todayVisits.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={6}
                          className="text-muted-foreground"
                        >
                          今日暂无就诊
                        </TableCell>
                      </TableRow>
                    ) : (
                      todayVisits.map((v) => (
                        <TableRow key={v.key}>
                          <TableCell>
                            <PatientLink id={v.patientId} name={v.name} />
                          </TableCell>
                          <TableCell>{v.phone}</TableCell>
                          <TableCell>{v.chartNo}</TableCell>
                          <TableCell>{TODAY_KIND_LABELS[v.kind]}</TableCell>
                          <TableCell>
                            {v.kind === "implant" && v.teeth?.length ? (
                              <TeethCell teeth={v.teeth.join(",")} />
                            ) : (
                              todayVisitDetail(v)
                            )}
                          </TableCell>
                          <TableCell>{v.doctor}</TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              ) : tab === "pendingRecord" ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>日期</TableHead>
                      <TableHead>时间</TableHead>
                      <TableHead>姓名</TableHead>
                      <TableHead>手机</TableHead>
                      <TableHead>病历号</TableHead>
                      <TableHead>类型</TableHead>
                      <TableHead>医生</TableHead>
                      <TableHead>操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="[&_tr:nth-child(odd)]:bg-muted/30">
                    {pendingRecordVisits.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={8}
                          className="text-muted-foreground"
                        >
                          暂无待写病历
                        </TableCell>
                      </TableRow>
                    ) : (
                      pendingRecordVisits.map((v) => (
                        <TableRow key={v.id}>
                          <TableCell>{v.visitDate}</TableCell>
                          <TableCell>{v.startTime}</TableCell>
                          <TableCell>
                            <PatientLink id={v.patientId} name={v.name} />
                          </TableCell>
                          <TableCell>{v.phone}</TableCell>
                          <TableCell>{v.chartNo}</TableCell>
                          <TableCell>{visitKindLabel(v.kind)}</TableCell>
                          <TableCell>{v.doctor}</TableCell>
                          <TableCell>
                            {canEditRecord ? (
                              <Button
                                variant="secondary"
                                nativeButton={false}
                                render={
                                  <Link
                                    to={`${ROUTES.patients.detail(v.patientId)}?tab=records&visit=${v.id}`}
                                  />
                                }
                              >
                                写病历
                              </Button>
                            ) : null}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              ) : tab === "followUp" && followUpKind === "task" ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>姓名</TableHead>
                      <TableHead>手机</TableHead>
                      <TableHead>病历号</TableHead>
                      <TableHead>类型</TableHead>
                      <TableHead>计划日期</TableHead>
                      <TableHead>内容</TableHead>
                      <TableHead>随访人员</TableHead>
                      <TableHead>操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="[&_tr:nth-child(odd)]:bg-muted/30">
                    {followUpTasks.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={8}
                          className="text-muted-foreground"
                        >
                          暂无待随访
                        </TableCell>
                      </TableRow>
                    ) : (
                      followUpTasks.map((f) => (
                        <TableRow key={f.id}>
                          <TableCell>
                            <PatientLink id={f.patientId} name={f.name} />
                          </TableCell>
                          <TableCell>{f.phone}</TableCell>
                          <TableCell>{f.chartNo}</TableCell>
                          <TableCell>
                            {followUpTypeLabel(f.type as FollowUpType)}
                          </TableCell>
                          <TableCell>{f.planDate}</TableCell>
                          <TableCell className="max-w-72 truncate">
                            {f.content}
                          </TableCell>
                          <TableCell>{f.doctor}</TableCell>
                          <TableCell>
                            <Button
                              type="button"
                              variant="secondary"
                              onClick={() => setCompleting(f)}
                            >
                              执行
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              ) : tab === "pendingCourse" ? (
                <PendingCourseTable
                  courses={visibleCourses}
                  emptyText={
                    courseKind === "regular"
                      ? "暂无待完成治疗"
                      : "暂无正畸待完成治疗"
                  }
                />
              ) : tab === "labCase" ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>姓名</TableHead>
                      <TableHead>手机</TableHead>
                      <TableHead>病历号</TableHead>
                      <TableHead>牙位</TableHead>
                      <TableHead>取模日期</TableHead>
                      <TableHead>送工时间</TableHead>
                      <TableHead>送工天数</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead>医生</TableHead>
                      <TableHead>操作</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visibleLabCases.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={10}
                          className="text-muted-foreground"
                        >
                          {labStatusFilter === "all"
                            ? "暂无加工件待办"
                            : `暂无${
                                LAB_FILTER_OPTIONS.find(
                                  (o) => o.value === labStatusFilter,
                                )?.label ?? ""
                              }`}
                        </TableCell>
                      </TableRow>
                    ) : (
                      visibleLabCases.map((c) => (
                        <TableRow key={c.id}>
                          <TableCell>
                            <PatientLink id={c.patientId} name={c.name} />
                          </TableCell>
                          <TableCell>{c.phone}</TableCell>
                          <TableCell>{c.chartNo}</TableCell>
                          <TableCell className="overflow-hidden p-0">
                            <TeethCell teeth={c.teeth} />
                          </TableCell>
                          <TableCell>{c.impressedAt}</TableCell>
                          <TableCell>{c.sentAt ?? ""}</TableCell>
                          <TableCell>
                            {formatDaysSinceSent(c.daysSinceSent)}
                          </TableCell>
                          <TableCell>{c.statusLabel}</TableCell>
                          <TableCell>{c.doctor}</TableCell>
                          <TableCell>
                            <div className="flex flex-wrap items-center justify-center gap-2">
                              {c.status === "pending_send" ? (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  disabled={labActingId === c.id}
                                  onClick={() => void actLabCase(c.id, "send")}
                                >
                                  送工
                                </Button>
                              ) : null}
                              {c.status === "in_lab" ? (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  disabled={labActingId === c.id}
                                  onClick={() => setReturning(c)}
                                >
                                  回件
                                </Button>
                              ) : null}
                              {c.status === "pending_try_abutment" ||
                              c.status === "pending_try_coping" ||
                              c.status === "pending_seat" ? (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  disabled={labActingId === c.id}
                                  onClick={() =>
                                    void actLabCase(c.id, "rework")
                                  }
                                >
                                  返工
                                </Button>
                              ) : null}
                              <Button
                                type="button"
                                variant="secondary"
                                disabled={labActingId === c.id}
                                onClick={() => void actLabCase(c.id, "cancel")}
                              >
                                取消
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>姓名</TableHead>
                      <TableHead>手机</TableHead>
                      <TableHead>病历号</TableHead>
                      <TableHead>标签</TableHead>
                      <TableHead>型号</TableHead>
                      <TableHead>上次就诊</TableHead>
                      <TableHead>距离上次就诊</TableHead>
                      <TableHead>医生</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="[&_tr:nth-child(odd)]:bg-muted/30">
                    {followUps.length === 0 ? (
                      <TableRow>
                        <TableCell
                          colSpan={8}
                          className="text-muted-foreground"
                        >
                          暂无正畸待随访
                        </TableCell>
                      </TableRow>
                    ) : (
                      followUps.map((f) => (
                        <TableRow key={f.id}>
                          <TableCell>
                            <PatientLink id={f.patientId} name={f.name} />
                          </TableCell>
                          <TableCell>{f.phone}</TableCell>
                          <TableCell>{f.chartNo}</TableCell>
                          <TableCell>
                            {orthodonticsCategoryLabel(f.category)}
                          </TableCell>
                          <TableCell>{f.applianceModel}</TableCell>
                          <TableCell>{f.lastVisitDate ?? ""}</TableCell>
                          <TableCell className="text-destructive">
                            {f.daysSinceLastVisit}天
                          </TableCell>
                          <TableCell>{f.doctor}</TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              )}
              <ScrollBar orientation="horizontal" />
            </ScrollArea>
            {loading ? (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/50">
                <Spinner className="size-8 opacity-60" />
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <CompleteFollowUpDialog
        open={completing != null}
        onOpenChange={(open) => {
          if (!open) setCompleting(null);
        }}
        followUp={completing}
        onDone={load}
      />
      <ReturnLabCaseDialog
        open={returning != null}
        onOpenChange={(open) => {
          if (!open) setReturning(null);
        }}
        labCase={returning}
        onDone={load}
      />
    </div>
  );
}
