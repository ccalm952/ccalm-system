import * as React from "react";
import dayjs from "dayjs";
import { toast } from "sonner";

import { DatePickerField } from "@/components/date-picker-field";
import { Button } from "@/components/ui/button";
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
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: ChargeOrder | null;
  visits: PatientVisit[];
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
  const [editingVisitId, setEditingVisitId] = React.useState("");
  const [savingVisit, setSavingVisit] = React.useState(false);
  const heldOrder = React.useRef(order);
  if (order) heldOrder.current = order;
  const shownOrder = order ?? heldOrder.current;

  const visitItems = [
    { value: NEW_VISIT, label: "新建就诊（按收款日期）" },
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
      setDoctor(order.doctor || todayVisit?.doctor || "");
      setEditingPaymentId(null);
      setEditingVisitId("");
    }
  }, [open, order, visits]);

  const editingPayment =
    shownOrder?.payments.find((payment) => payment.id === editingPaymentId) ??
    null;

  async function save() {
    if (!order) return;
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) {
      toast.error("请填写收款金额");
      return;
    }
    if (value > order.owed) {
      toast.error("收款金额不能超过欠费");
      return;
    }
    if (!visitId) {
      toast.error("请选择关联就诊或新建就诊");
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
      toast.success("已收款");
      onOpenChange(false);
      await onSaved();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSaving(false);
    }
  }

  async function savePaymentVisit() {
    if (!order || !editingPayment) return;
    if (!editingVisitId) {
      toast.error("请选择关联就诊或新建就诊");
      return;
    }
    setSavingVisit(true);
    try {
      await api(
        "PATCH",
        `/charges/${order.id}/payments/${editingPayment.id}`,
        editingVisitId === NEW_VISIT
          ? { createVisit: true, visitDate: editingPayment.paidAt }
          : { visitId: Number(editingVisitId) },
      );
      toast.success("已更新关联就诊");
      setEditingPaymentId(null);
      await onSaved();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSavingVisit(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>收款</DialogTitle>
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
                      <TableHead>日期</TableHead>
                      <TableHead>方式</TableHead>
                      <TableHead>医生</TableHead>
                      <TableHead>就诊</TableHead>
                      <TableHead>金额</TableHead>
                      <TableHead>操作</TableHead>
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
                        <TableCell>
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => {
                              setEditingPaymentId(p.id);
                              setEditingVisitId(
                                p.visitId != null ? String(p.visitId) : "",
                              );
                            }}
                          >
                            {p.visitId != null ? "更改就诊" : "关联就诊"}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </ScrollArea>
            ) : null}
            {editingPayment ? (
              <div className="grid gap-3 rounded-xl border bg-muted/30 p-3">
                <div className="text-sm">
                  {editingPayment.paidAt}收款的关联就诊
                </div>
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
                    保存关联
                  </Button>
                </div>
              </div>
            ) : null}
            {shownOrder.owed > 0 && shownOrder.status !== "void" ? (
              <>
                <Input
                  type="number"
                  min={0}
                  placeholder="收款金额"
                  className="[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
                <div className="grid grid-cols-2 gap-4">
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
                  <DatePickerField
                    value={paidAt}
                    onValueChange={setPaidAt}
                    placeholder="收款日期"
                  />
                </div>
                <div className="grid gap-1.5">
                  <span className="text-muted-foreground">收款医生</span>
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
          {shownOrder && shownOrder.owed > 0 && shownOrder.status !== "void" ? (
            <Button type="button" disabled={saving} onClick={() => void save()}>
              确定
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
