import * as React from "react";
import { ChevronDown } from "lucide-react";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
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
import { api } from "@/lib/api";
import {
  CHARGE_STATE_LABELS,
  formatChargeAmount,
} from "@/lib/charges/charge-calc";
import { errorMessage } from "@/lib/errorMessage";
import { can } from "@/lib/permissions";
import { useAuth } from "@/lib/use-auth";
import { visitKindLabel } from "@/lib/visits/visit-options";
import { cn } from "cn";
import { ChargePaymentDialog } from "./charge-payment-dialog";
import type {
  ChargeOrder,
  ChargesResponse,
  PatientVisit,
} from "./patient-detail-types";

type Confirm = { order: ChargeOrder };

function SummaryItem({
  label,
  value,
  danger,
}: {
  label: string;
  value: number;
  danger?: boolean;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-muted-foreground">{label}</span>
      <span
        className={cn(
          "text-2xl font-medium tabular-nums",
          danger && value > 0 && "text-destructive",
        )}
      >
        {formatChargeAmount(value)}
      </span>
    </div>
  );
}

export function PatientChargesTab({ patientId }: { patientId: number }) {
  const { me } = useAuth();
  const canEdit = can(me, "charge.edit");
  const [data, setData] = React.useState<ChargesResponse>({
    summary: { receivable: 0, paid: 0, owed: 0 },
    orders: [],
  });
  const [visits, setVisits] = React.useState<PatientVisit[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [paying, setPaying] = React.useState<ChargeOrder | null>(null);
  const [confirm, setConfirm] = React.useState<Confirm | null>(null);
  const heldConfirm = React.useRef(confirm);
  if (confirm) heldConfirm.current = confirm;
  const shownConfirm = confirm ?? heldConfirm.current;
  const [expandedPayments, setExpandedPayments] = React.useState<Set<number>>(
    () => new Set(),
  );

  const load = React.useCallback(async () => {
    setLoading(true);
    try {
      const [c, v] = await Promise.all([
        api<ChargesResponse>("GET", `/charges?patientId=${patientId}`),
        api<PatientVisit[]>("GET", `/visits?patientId=${patientId}`),
      ]);
      setData(c);
      setVisits(v);
      setPaying((prev) =>
        prev ? (c.orders.find((order) => order.id === prev.id) ?? prev) : prev,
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

  async function runConfirm() {
    if (!confirm) return;
    try {
      await api("DELETE", `/charges/${confirm.order.id}`);
      toast.success("已删除");
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setConfirm(null);
    }
  }

  function togglePayments(orderId: number) {
    setExpandedPayments((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>消费概览</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-3 gap-4">
          <SummaryItem label="应收合计" value={data.summary.receivable} />
          <SummaryItem label="实收合计" value={data.summary.paid} />
          <SummaryItem label="欠费" value={data.summary.owed} danger />
        </CardContent>
      </Card>

      <Card>
        <CardContent className="relative">
          <ScrollArea className="w-full max-w-full [&_[data-slot=table-container]]:w-auto [&_[data-slot=table-container]]:overflow-x-visible">
            <Table className="min-w-[960px]">
              <TableHeader>
                <TableRow>
                  <TableHead>开单日期</TableHead>
                  <TableHead>项目</TableHead>
                  <TableHead>应收</TableHead>
                  <TableHead>实收</TableHead>
                  <TableHead>欠费</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead>操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {!loading && !data.orders.length ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-muted-foreground">
                      暂无收费记录
                    </TableCell>
                  </TableRow>
                ) : null}
                {data.orders.map((o, index) => (
                  <React.Fragment key={o.id}>
                    <TableRow
                      className={cn(
                        o.status === "void" && "text-muted-foreground",
                        index % 2 === 1 && "bg-muted/30",
                      )}
                    >
                      <TableCell>{o.chargeDate}</TableCell>
                      <TableCell className="max-w-48 truncate">
                        {o.items.map((i) => i.name).join("，")}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {formatChargeAmount(o.receivable)}
                      </TableCell>
                      <TableCell className="tabular-nums">
                        {o.payments.length ? (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 hover:underline"
                            onClick={() => togglePayments(o.id)}
                          >
                            {formatChargeAmount(o.paid)}
                            <span className="text-xs text-muted-foreground">
                              ({o.payments.length}笔)
                            </span>
                            <ChevronDown
                              className={cn(
                                "size-3.5 text-muted-foreground transition-transform",
                                expandedPayments.has(o.id) && "rotate-180",
                              )}
                            />
                          </button>
                        ) : (
                          formatChargeAmount(o.paid)
                        )}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "tabular-nums",
                          o.owed > 0 && "text-destructive",
                        )}
                      >
                        {formatChargeAmount(o.owed)}
                      </TableCell>
                      <TableCell>
                        <StatusText
                          tone={
                            o.state === "settled"
                              ? "primary"
                              : o.state === "owing"
                                ? "danger"
                                : "muted"
                          }
                        >
                          {CHARGE_STATE_LABELS[o.state]}
                        </StatusText>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <div className="flex items-center justify-center gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            onClick={() => setPaying(o)}
                          >
                            {canEdit &&
                            o.state === "owing" &&
                            o.status !== "void"
                              ? "收费"
                              : "收费明细"}
                          </Button>
                          {canEdit && o.payments.length === 0 ? (
                            <Button
                              type="button"
                              variant="secondary"
                              onClick={() => setConfirm({ order: o })}
                            >
                              删除
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                    {expandedPayments.has(o.id) && o.payments.length ? (
                      <TableRow className="bg-muted/20 hover:bg-muted/20">
                        <TableCell colSpan={7} className="p-0 text-left">
                          <div className="px-6 py-3">
                            <div className="mb-2 text-sm text-muted-foreground">
                              收费明细（{o.payments.length} 笔）
                            </div>
                            <Table className="max-w-3xl">
                              <TableHeader>
                                <TableRow>
                                  <TableHead>收费日期</TableHead>
                                  <TableHead>方式</TableHead>
                                  <TableHead>收费医生</TableHead>
                                  <TableHead>金额</TableHead>
                                  <TableHead>关联就诊</TableHead>
                                </TableRow>
                              </TableHeader>
                              <TableBody>
                                {o.payments.map((p) => (
                                  <TableRow key={p.id}>
                                    <TableCell>{p.paidAt}</TableCell>
                                    <TableCell>{p.method || "—"}</TableCell>
                                    <TableCell>{p.doctor || "—"}</TableCell>
                                    <TableCell className="tabular-nums">
                                      {formatChargeAmount(p.amount)}
                                    </TableCell>
                                    <TableCell>
                                      {p.visitDate
                                        ? `${p.visitDate}${
                                            p.visitKind
                                              ? ` ${visitKindLabel(p.visitKind)}`
                                              : ""
                                          }`
                                        : "未关联"}
                                    </TableCell>
                                  </TableRow>
                                ))}
                              </TableBody>
                            </Table>
                          </div>
                        </TableCell>
                      </TableRow>
                    ) : null}
                  </React.Fragment>
                ))}
              </TableBody>
            </Table>
            <ScrollBar orientation="horizontal" />
          </ScrollArea>
          {loading ? (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/50">
              <Spinner className="size-8 opacity-60" />
            </div>
          ) : null}
        </CardContent>
      </Card>

      <ChargePaymentDialog
        open={paying != null}
        onOpenChange={(open) => {
          if (!open) setPaying(null);
        }}
        order={paying}
        visits={visits}
        canEdit={canEdit}
        onSaved={load}
      />

      <AlertDialog
        open={confirm != null}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>删除</AlertDialogTitle>
            <AlertDialogDescription>
              确定删除{shownConfirm?.order.chargeDate ?? ""}的收费单吗？
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={() => void runConfirm()}>
              确定
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
