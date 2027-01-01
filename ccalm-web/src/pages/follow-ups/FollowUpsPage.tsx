import * as React from "react";
import { SearchIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import { DatePickerField } from "@/components/date-picker-field";
import { CompleteFollowUpDialog } from "@/components/follow-ups/complete-follow-up-dialog";
import { TablePagination } from "@/components/table-pagination";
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
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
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
import { StatusText } from "@/components/ui/status-text";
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
import {
  FOLLOW_UP_DATE_PRESET_OPTIONS,
  FOLLOW_UP_LIST_STATUS_OPTIONS,
  filterFollowUpRows,
  followUpDateRange,
  followUpDoctors,
  sortFollowUpRows,
  type FollowUpDatePreset,
  type FollowUpListStatus,
} from "@/lib/follow-ups/list-filter";
import {
  followUpStatusLabel,
  followUpTypeLabel,
} from "@/lib/follow-ups/options";
import { todayFollowUpDate } from "@/lib/follow-ups/plan-date";
import type { FollowUp } from "@/lib/follow-ups/types";
import { paginateRows } from "@/lib/pagination";
import { FollowUpDialog } from "@/pages/patients/follow-up-dialog";

const ALL_DOCTORS = "all";

export function FollowUpsPage() {
  const today = todayFollowUpDate();
  const [status, setStatus] = React.useState<FollowUpListStatus>("pending");
  const [datePreset, setDatePreset] = React.useState<FollowUpDatePreset>("all");
  const [customFrom, setCustomFrom] = React.useState("");
  const [customTo, setCustomTo] = React.useState("");
  const [doctor, setDoctor] = React.useState(ALL_DOCTORS);
  const [searchQuery, setSearchQuery] = React.useState("");
  const [rows, setRows] = React.useState<FollowUp[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [page, setPage] = React.useState(1);
  const [pageSize, setPageSize] = React.useState(20);
  const [editing, setEditing] = React.useState<FollowUp | null>(null);
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [completing, setCompleting] = React.useState<FollowUp | null>(null);
  const [cancelling, setCancelling] = React.useState<FollowUp | null>(null);
  const heldCancelling = React.useRef(cancelling);
  if (cancelling) heldCancelling.current = cancelling;
  const shownCancelling = cancelling ?? heldCancelling.current;

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const qs = status === "all" ? "" : `?status=${status}`;
      setRows(await api<FollowUp[]>("GET", `/follow-ups${qs}`));
    } catch (e) {
      toast.error(errorMessage(e));
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [status]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const doctors = React.useMemo(() => followUpDoctors(rows), [rows]);
  const doctorItems = React.useMemo(
    () => [
      { value: ALL_DOCTORS, label: "全部人员" },
      ...doctors.map((name) => ({ value: name, label: name })),
    ],
    [doctors],
  );
  const dateRange = followUpDateRange(datePreset, today, customFrom, customTo);
  const filtered = React.useMemo(
    () =>
      sortFollowUpRows(
        filterFollowUpRows(rows, {
          q: searchQuery,
          doctor: doctor === ALL_DOCTORS ? "" : doctor,
          from: dateRange?.from ?? "",
          to: dateRange?.to ?? "",
        }),
      ),
    [rows, searchQuery, doctor, dateRange],
  );
  const { total, totalPages, currentPage, pageRows } = paginateRows(
    filtered,
    page,
    pageSize,
  );

  React.useEffect(() => {
    setPage(1);
  }, [status, datePreset, customFrom, customTo, doctor, searchQuery, pageSize]);

  React.useEffect(() => {
    if (doctor !== ALL_DOCTORS && !doctors.includes(doctor)) {
      setDoctor(ALL_DOCTORS);
    }
  }, [doctor, doctors]);

  async function cancel() {
    if (!cancelling) return;
    try {
      await api("POST", `/follow-ups/${cancelling.id}/cancel`);
      toast.success("已取消");
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setCancelling(null);
    }
  }

  const pickerEndMonth = new Date(new Date().getFullYear() + 2, 11);

  return (
    <div className="p-4 md:p-6">
      <Card>
        <CardHeader className="space-y-0">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Select
              items={FOLLOW_UP_LIST_STATUS_OPTIONS}
              value={status}
              onValueChange={(v: FollowUpListStatus | null) => {
                if (v) setStatus(v);
              }}
            >
              <SelectTrigger className="w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {FOLLOW_UP_LIST_STATUS_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <Select
              items={FOLLOW_UP_DATE_PRESET_OPTIONS}
              value={datePreset}
              onValueChange={(v: FollowUpDatePreset | null) => {
                if (v) setDatePreset(v);
              }}
            >
              <SelectTrigger className="w-28">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {FOLLOW_UP_DATE_PRESET_OPTIONS.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            {datePreset === "custom" ? (
              <>
                <DatePickerField
                  value={customFrom}
                  onValueChange={setCustomFrom}
                  placeholder="开始日期"
                  captionLayout="dropdown"
                  endMonth={pickerEndMonth}
                />
                <DatePickerField
                  value={customTo}
                  onValueChange={setCustomTo}
                  placeholder="结束日期"
                  captionLayout="dropdown"
                  endMonth={pickerEndMonth}
                />
              </>
            ) : null}
            <Select
              items={doctorItems}
              value={doctor}
              onValueChange={(v: string | null) => {
                if (v) setDoctor(v);
              }}
            >
              <SelectTrigger className="w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {doctorItems.map((o) => (
                    <SelectItem key={o.value} value={o.value}>
                      {o.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <InputGroup className="w-40 sm:w-56">
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="姓名/手机/病历号"
              />
            </InputGroup>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-(--card-spacing)">
          <div className="relative">
            <ScrollArea className="w-full max-w-full [&_[data-slot=table-container]]:w-auto [&_[data-slot=table-container]]:overflow-x-visible">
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
                    <TableHead>状态</TableHead>
                    <TableHead className="text-right">操作</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody className="[&_tr:nth-child(odd)]:bg-muted/30">
                  {pageRows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={9} className="text-muted-foreground">
                        暂无随访
                      </TableCell>
                    </TableRow>
                  ) : (
                    pageRows.map((row) => (
                      <TableRow key={row.id}>
                        <TableCell>
                          <Button
                            variant="link"
                            nativeButton={false}
                            render={
                              <Link
                                to={ROUTES.patients.detail(row.patientId)}
                              />
                            }
                          >
                            {row.name}
                          </Button>
                        </TableCell>
                        <TableCell>{row.phone}</TableCell>
                        <TableCell>{row.chartNo}</TableCell>
                        <TableCell>{followUpTypeLabel(row.type)}</TableCell>
                        <TableCell>{row.planDate}</TableCell>
                        <TableCell className="max-w-72 truncate">
                          {row.content}
                        </TableCell>
                        <TableCell>{row.doctor}</TableCell>
                        <TableCell>
                          <StatusText
                            tone={
                              row.status === "done"
                                ? "primary"
                                : row.status === "pending"
                                  ? "warning"
                                  : "muted"
                            }
                          >
                            {followUpStatusLabel(row.status)}
                          </StatusText>
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap items-center justify-end gap-2">
                            {row.status === "pending" ? (
                              <>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  onClick={() => setCompleting(row)}
                                >
                                  执行
                                </Button>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  onClick={() => {
                                    setEditing(row);
                                    setDialogOpen(true);
                                  }}
                                >
                                  编辑
                                </Button>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  onClick={() => setCancelling(row)}
                                >
                                  取消
                                </Button>
                              </>
                            ) : null}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
              <ScrollBar orientation="horizontal" />
            </ScrollArea>
            {loading ? (
              <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/50">
                <Spinner className="size-8 opacity-60" />
              </div>
            ) : null}
          </div>
          <TablePagination
            selectedCount={0}
            total={total}
            currentPage={currentPage}
            totalPages={totalPages}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </CardContent>
      </Card>

      <FollowUpDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        patientId={editing?.patientId ?? 0}
        followUp={editing}
        onSaved={load}
      />
      <CompleteFollowUpDialog
        open={completing != null}
        onOpenChange={(open) => {
          if (!open) setCompleting(null);
        }}
        followUp={completing}
        onDone={load}
      />
      <AlertDialog
        open={cancelling != null}
        onOpenChange={(open) => {
          if (!open) setCancelling(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>取消随访</AlertDialogTitle>
            <AlertDialogDescription>
              确定取消{shownCancelling?.name} {shownCancelling?.planDate}{" "}
              的随访吗？
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>返回</AlertDialogCancel>
            <AlertDialogAction onClick={() => void cancel()}>
              确定
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
