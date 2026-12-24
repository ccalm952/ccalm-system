import * as React from "react";
import dayjs from "dayjs";
import { toast } from "sonner";

import { DatePickerField } from "@/components/date-picker-field";
import { Button } from "@/components/ui/button";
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
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/api";
import { formatChargeAmount, PAY_METHODS } from "@/lib/charges/charge-calc";
import { errorMessage } from "@/lib/errorMessage";
import { visitKindLabel } from "@/lib/visits/visit-options";
import { StaffSelect } from "./staff-combobox";
import type { ChargeOrder, PatientVisit } from "./patient-detail-types";

const NEW_VISIT = "new";

export function ChargePaymentDialog({
  open,
  onOpenChange,
  order,
  visits,
  canEdit,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: ChargeOrder | null;
  visits: PatientVisit[];
  canEdit: boolean;
  onSaved: () => void | Promise<void>;
}) {
  const [amount, setAmount] = React.useState("");
  const [method, setMethod] = React.useState(PAY_METHODS[0]);
  const [paidAt, setPaidAt] = React.useState("");
  const [visitId, setVisitId] = React.useState("");
  const [doctor, setDoctor] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [editingPaymentId, setEditingPaymentId] = React.useState<number | null>(
    null,
  );
  const [editingAmount, setEditingAmount] = React.useState("");
  const [editingMethod, setEditingMethod] = React.useState(PAY_METHODS[0]);
  const [editingPaidAt, setEditingPaidAt] = React.useState("");
  const [editingVisitId, setEditingVisitId] = React.useState("");
  const [editingDoctor, setEditingDoctor] = React.useState("");
  const [savingVisit, setSavingVisit] = React.useState(false);
  const [deletingPaymentId, setDeletingPaymentId] = React.useState<
    number | null
  >(null);
  const heldOrder = React.useRef(order);
  if (order) heldOrder.current = order;
  const shownOrder = order ?? heldOrder.current;

  const visitItems = [
    { value: NEW_VISIT, label: "新建就诊（按收费日期）" },
    ...visits.map((v) => ({
      value: String(v.id),
      label: `${v.visitDate} ${visitKindLabel(v.kind)}`,
    })),
  ];

  React.useEffect(() => {
    if (open && order) {
      setAmount(order.owed > 0 ? String(order.owed) : "");
      setMethod(PAY_METHODS[0]);
      const today = dayjs().format("YYYY-MM-DD");
      const todayVisit = visits.find((visit) => visit.visitDate === today);
      setPaidAt(today);
      setVisitId(todayVisit ? String(todayVisit.id) : NEW_VISIT);
      setDoctor(todayVisit?.doctor || "");
      setEditingPaymentId(null);
      setEditingAmount("");
      setEditingMethod(PAY_METHODS[0]);
      setEditingPaidAt("");
      setEditingVisitId("");
      setEditingDoctor("");
      setDeletingPaymentId(null);
    }
  }, [open, order, visits]);

  const editingPayment =
    shownOrder?.payments.find((payment) => payment.id === editingPaymentId) ??
    null;
  const editingMethodItems =
    editingMethod && !(PAY_METHODS as readonly string[]).includes(editingMethod)
      ? [editingMethod, ...PAY_METHODS]
      : [...PAY_METHODS];

  async function save() {
    if (!order) return;
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      toast.error("请填写收费金额");
      return;
    }
    if (value > order.owed) {
      toast.error("收费金额不能超过欠费");
      return;
    }
    if (!visitId) {
      toast.error("请选择关联就诊或新建就诊");
      return;
    }
    if (!doctor.trim()) {
      toast.error("请选择收费医生");
      return;
    }
    setSaving(true);
    try {
      await api("POST", `/charges/${order.id}/payments`, {
        amount: value,
        method,
        doctor,
        paidAt,
        ...(visitId === NEW_VISIT
          ? { createVisit: true, visitDate: paidAt }
          : { visitId: Number(visitId) }),
      });
      toast.success("已收费");
      onOpenChange(false);
      await onSaved();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  async function removePayment() {
    if (!order || deletingPaymentId == null) return;
    try {
      await api("DELETE", `/charges/${order.id}/payments/${deletingPaymentId}`);
      toast.success("已删除收费");
      setDeletingPaymentId(null);
      setEditingPaymentId(null);
      await onSaved();
    } catch (e) {
      toast.error(errorMessage(e));
    }
  }

  async function savePaymentVisit() {
    if (!order || !editingPayment) return;
    const value = Number(editingAmount);
    if (!Number.isFinite(value) || value <= 0) {
      toast.error("请填写收费金额");
      return;
    }
    const maxAmount = order.owed + editingPayment.amount;
    if (value > maxAmount) {
      toast.error("收费金额不能超过欠费");
      return;
    }
    if (!editingPaidAt) {
      toast.error("请选择收费日期");
      return;
    }
    if (!editingVisitId) {
      toast.error("请选择关联就诊或新建就诊");
      return;
    }
    if (!editingDoctor.trim()) {
      toast.error("请选择收费医生");
      return;
    }
    setSavingVisit(true);
    try {
      await api("PATCH", `/charges/${order.id}/payments/${editingPayment.id}`, {
        amount: value,
        method: editingMethod,
        paidAt: editingPaidAt,
        doctor: editingDoctor,
        ...(editingVisitId === NEW_VISIT
          ? { createVisit: true, visitDate: editingPaidAt }
          : { visitId: Number(editingVisitId) }),
      });
      toast.success("已更新收费");
      setEditingPaymentId(null);
      await onSaved();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSavingVisit(false);
    }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>收费</DialogTitle>
          </DialogHeader>
          {shownOrder ? (
            <div className="grid gap-4">
              <div className="grid grid-cols-3 gap-2 tabular-nums">
                <div>
                  <div className="text-muted-foreground">应收</div>
                  <div className="font-medium">
                    {formatChargeAmount(shownOrder.receivable)}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">已收</div>
                  <div className="font-medium">
                    {formatChargeAmount(shownOrder.paid)}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">欠费</div>
                  <div className="font-medium text-destructive">
                    {formatChargeAmount(shownOrder.owed)}
                  </div>
                </div>
              </div>
              {shownOrder.payments.length ? (
                <ScrollArea
                  scrollbars="horizontal"
                  className="w-full max-w-full min-w-0 [&_[data-slot=table-container]]:w-auto [&_[data-slot=table-container]]:overflow-x-visible"
                >
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>收费日期</TableHead>
                        <TableHead>方式</TableHead>
                        <TableHead>收费医生</TableHead>
                        <TableHead>就诊</TableHead>
                        <TableHead>金额</TableHead>
                        {canEdit && shownOrder.status !== "void" ? (
                          <TableHead>操作</TableHead>
                        ) : null}
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {shownOrder.payments.map((p) => (
                        <TableRow key={p.id}>
                          <TableCell>{p.paidAt}</TableCell>
                          <TableCell>{p.method || "—"}</TableCell>
                          <TableCell>{p.doctor || "—"}</TableCell>
                          <TableCell>
                            {p.visitDate
                              ? `${p.visitDate}${
                                  p.visitKind
                                    ? ` ${visitKindLabel(p.visitKind)}`
                                    : ""
                                }`
                              : "—"}
                          </TableCell>
                          <TableCell className="tabular-nums">
                            {formatChargeAmount(p.amount)}
                          </TableCell>
                          {canEdit && shownOrder.status !== "void" ? (
                            <TableCell>
                              <div className="flex items-center gap-2">
                                <Button
                                  type="button"
                                  variant="secondary"
                                  onClick={() => {
                                    setEditingPaymentId(p.id);
                                    setEditingAmount(String(p.amount));
                                    setEditingMethod(
                                      p.method || PAY_METHODS[0],
                                    );
                                    setEditingPaidAt(p.paidAt);
                                    setEditingVisitId(
                                      p.visitId != null
                                        ? String(p.visitId)
                                        : "",
                                    );
                                    setEditingDoctor(p.doctor);
                                  }}
                                >
                                  编辑
                                </Button>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  onClick={() => setDeletingPaymentId(p.id)}
                                >
                                  删除
                                </Button>
                              </div>
                            </TableCell>
                          ) : null}
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </ScrollArea>
              ) : null}
              {canEdit && editingPayment ? (
                <div className="grid gap-3 rounded-xl border bg-muted/30 p-3">
                  <div className="text-sm">
                    编辑{editingPayment.paidAt}的收费
                  </div>
                  <Input
                    type="number"
                    min={0}
                    placeholder="收费金额"
                    className="[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    value={editingAmount}
                    onChange={(e) => setEditingAmount(e.target.value)}
                  />
                  <div className="grid grid-cols-2 items-end gap-4">
                    <Select
                      value={editingMethod}
                      onValueChange={(v: string | null) => {
                        if (v) setEditingMethod(v);
                      }}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {editingMethodItems.map((m) => (
                            <SelectItem key={m} value={m}>
                              {m}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    <div className="grid gap-1.5">
                      <span className="text-muted-foreground">收费日期</span>
                      <DatePickerField
                        value={editingPaidAt}
                        onValueChange={setEditingPaidAt}
                        placeholder="收费日期"
                      />
                    </div>
                  </div>
                  <div className="grid gap-1.5">
                    <span className="text-muted-foreground">收费医生</span>
                    <StaffSelect
                      pool="doctors"
                      placeholder="选择医生"
                      value={editingDoctor}
                      onValueChange={setEditingDoctor}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <span className="text-muted-foreground">关联就诊</span>
                    <Select
                      items={visitItems}
                      value={editingVisitId}
                      onValueChange={(v: string | null) => {
                        if (v) setEditingVisitId(v);
                      }}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue placeholder="选择关联就诊" />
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
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setEditingPaymentId(null)}
                    >
                      取消
                    </Button>
                    <Button
                      type="button"
                      disabled={savingVisit}
                      onClick={() => void savePaymentVisit()}
                    >
                      保存
                    </Button>
                  </div>
                </div>
              ) : null}
              {canEdit &&
              shownOrder.owed > 0 &&
              shownOrder.status !== "void" ? (
                <>
                  <Input
                    type="number"
                    min={0}
                    placeholder="收费金额"
                    className="[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                  <div className="grid grid-cols-2 items-end gap-4">
                    <Select
                      value={method}
                      onValueChange={(v: string | null) => {
                        if (v) setMethod(v);
                      }}
                    >
                      <SelectTrigger className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectGroup>
                          {PAY_METHODS.map((m) => (
                            <SelectItem key={m} value={m}>
                              {m}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      </SelectContent>
                    </Select>
                    <div className="grid gap-1.5">
                      <span className="text-muted-foreground">收费日期</span>
                      <DatePickerField
                        value={paidAt}
                        onValueChange={setPaidAt}
                        placeholder="收费日期"
                      />
                    </div>
                  </div>
                  <div className="grid gap-1.5">
                    <span className="text-muted-foreground">收费医生</span>
                    <StaffSelect
                      pool="doctors"
                      placeholder="选择医生"
                      value={doctor}
                      onValueChange={setDoctor}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <span className="text-muted-foreground">关联就诊</span>
                    <Select
                      items={visitItems}
                      value={visitId}
                      onValueChange={(v: string | null) => {
                        if (!v) return;
                        const visit = visits.find((x) => String(x.id) === v);
                        setVisitId(v);
                        if (visit?.visitDate) setPaidAt(visit.visitDate);
                        if (!doctor && visit?.doctor) setDoctor(visit.doctor);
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
                  </div>
                </>
              ) : null}
            </div>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="secondary"
              onClick={() => onOpenChange(false)}
            >
              取消
            </Button>
            {canEdit &&
            shownOrder &&
            shownOrder.owed > 0 &&
            shownOrder.status !== "void" ? (
              <Button
                type="button"
                disabled={saving}
                onClick={() => void save()}
              >
                确定
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <AlertDialog
        open={deletingPaymentId != null}
        onOpenChange={(next) => {
          if (!next) setDeletingPaymentId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除收费</AlertDialogTitle>
            <AlertDialogDescription>
              确定删除这笔收费吗？删除后欠费会按剩余已收重算。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={() => void removePayment()}>
              确定
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
