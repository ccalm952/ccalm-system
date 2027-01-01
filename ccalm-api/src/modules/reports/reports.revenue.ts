import dayjs from "dayjs";

import { roundMoney } from "../charges/charge-calc";
import type { RevenueGranularity } from "./dto/revenue-query.dto";

export type RevenueChargeItem = {
  name: string;
  amount: number;
  feeItemId: number | null;
};

export type RevenuePaymentInput = {
  id: number;
  amount: number;
  method: string;
  doctor: string;
  paidAt: string;
};

export type RevenueOrderInput = {
  id: number;
  patientId: number;
  patientName: string;
  chargeDate: string;
  receivable: number;
  items: RevenueChargeItem[];
  payments: RevenuePaymentInput[];
};

export type RevenueFeeItemInput = {
  id: number;
  name: string;
  category: string;
};

export type RevenueDistributionRow = {
  name: string;
  received: number;
  receivable: number;
};

export type RevenueReceivedDetail = {
  paymentId: number;
  paidAt: string;
  amount: number;
  method: string;
  doctor: string;
  orderId: number;
  patientId: number;
  patientName: string;
  chargeDate: string;
  items: string[];
  collection: "period" | "prior";
};

export type RevenueReceivableDetail = {
  orderId: number;
  chargeDate: string;
  patientId: number;
  patientName: string;
  items: string[];
  amount: number;
  paid: number;
  owed: number;
};

export type RevenueOwingOrder = {
  id: number;
  chargeDate: string;
  patientId: number;
  patientName: string;
  items: string[];
  receivable: number;
  paid: number;
  owed: number;
  agingDays: number;
};

type Acc = { received: number; receivable: number };
type FeeMeta = { category: string; item: string };
type DetailMap<T> = Map<string, T[]>;

function labelOf(name: string): string {
  return name.trim() || "未指定";
}

function addAcc(map: Map<string, Acc>, name: string, add: Partial<Acc>): void {
  const label = labelOf(name);
  const cur = map.get(label) ?? { received: 0, receivable: 0 };
  cur.received += add.received ?? 0;
  cur.receivable += add.receivable ?? 0;
  map.set(label, cur);
}

function pushDetail<T>(map: DetailMap<T>, name: string, row: T): void {
  const label = labelOf(name);
  const list = map.get(label) ?? [];
  list.push(row);
  map.set(label, list);
}

function toRows(map: Map<string, Acc>): RevenueDistributionRow[] {
  return [...map.entries()]
    .map(([name, v]) => ({
      name,
      received: roundMoney(v.received),
      receivable: roundMoney(v.receivable),
    }))
    .filter((row) => row.received !== 0 || row.receivable !== 0)
    .sort(
      (a, b) =>
        b.received - a.received ||
        b.receivable - a.receivable ||
        a.name.localeCompare(b.name, "zh-CN"),
    );
}

function toDetailRecord<T>(map: DetailMap<T>): Record<string, T[]> {
  return Object.fromEntries(map);
}

function weekStart(date: string): string {
  const d = dayjs(date);
  return d.subtract((d.day() + 6) % 7, "day").format("YYYY-MM-DD");
}

function paidTotal(order: RevenueOrderInput): number {
  return order.payments.reduce((sum, payment) => sum + payment.amount, 0);
}

function orderItems(order: RevenueOrderInput): string[] {
  return order.items.map((item) => item.name);
}

function agingDays(order: RevenueOrderInput, asOf: string): number {
  const firstPaidAt = [...order.payments]
    .map((payment) => payment.paidAt)
    .sort()[0];
  const start = firstPaidAt ?? order.chargeDate;
  return Math.max(0, dayjs(asOf).diff(dayjs(start), "day"));
}

/** 按项目金额分摊实收，尾差落在最后一项，保证分摊合计等于该笔实收 */
export function allocateReceived(
  paid: number,
  items: RevenueChargeItem[],
): { item: RevenueChargeItem; share: number }[] {
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  if (!items.length || total <= 0) return [];
  let allocated = 0;
  return items.map((item, index) => {
    const share =
      index === items.length - 1
        ? roundMoney(paid - allocated)
        : roundMoney((paid * item.amount) / total);
    allocated = roundMoney(allocated + share);
    return { item, share };
  });
}

export function buildRevenueReport(input: {
  from: string;
  to: string;
  granularity: RevenueGranularity;
  asOf: string;
  orders: RevenueOrderInput[];
  feeItems: RevenueFeeItemInput[];
}) {
  const { from, to, granularity, asOf, orders, feeItems } = input;
  const days = dayjs(to).diff(dayjs(from), "day") + 1;

  const feeById = new Map<number, FeeMeta>();
  for (const item of feeItems) {
    feeById.set(item.id, { category: item.category, item: item.name });
  }

  const resolveFee = (name: string, feeItemId: number | null): FeeMeta => {
    if (feeItemId != null) {
      const hit = feeById.get(feeItemId);
      if (hit) return hit;
    }
    const trimmed = name.trim();
    return { category: "其他", item: trimmed || "未分类" };
  };

  const periodOrders = orders.filter(
    (order) => order.chargeDate >= from && order.chargeDate <= to,
  );
  const periodPayments = orders.flatMap((order) =>
    order.payments
      .filter((payment) => payment.paidAt >= from && payment.paidAt <= to)
      .map((payment) => ({ order, payment })),
  );

  let periodCollected = 0;
  let priorCollected = 0;
  for (const { order, payment } of periodPayments) {
    if (order.chargeDate < from) priorCollected += payment.amount;
    else periodCollected += payment.amount;
  }
  periodCollected = roundMoney(periodCollected);
  priorCollected = roundMoney(priorCollected);
  const received = roundMoney(periodCollected + priorCollected);
  const receivable = roundMoney(
    periodOrders.reduce((sum, order) => sum + order.receivable, 0),
  );
  const outstanding = roundMoney(
    periodOrders.reduce((sum, order) => {
      return sum + Math.max(0, order.receivable - paidTotal(order));
    }, 0),
  );

  const owingOrders: RevenueOwingOrder[] = [];
  const owingPatientIds = new Set<number>();
  let clinicOutstanding = 0;
  for (const order of orders) {
    const paid = paidTotal(order);
    const owed = roundMoney(Math.max(0, order.receivable - paid));
    if (owed <= 0) continue;
    clinicOutstanding += owed;
    owingPatientIds.add(order.patientId);
    owingOrders.push({
      id: order.id,
      chargeDate: order.chargeDate,
      patientId: order.patientId,
      patientName: order.patientName,
      items: orderItems(order),
      receivable: roundMoney(order.receivable),
      paid: roundMoney(paid),
      owed,
      agingDays: agingDays(order, asOf),
    });
  }
  clinicOutstanding = roundMoney(clinicOutstanding);
  owingOrders.sort(
    (a, b) =>
      b.agingDays - a.agingDays ||
      b.owed - a.owed ||
      b.chargeDate.localeCompare(a.chargeDate) ||
      b.id - a.id,
  );

  const patientIds = new Set<number>();
  for (const order of periodOrders) patientIds.add(order.patientId);
  for (const { order } of periodPayments) patientIds.add(order.patientId);
  const patientCount = patientIds.size;

  const doctorMap = new Map<string, Acc>();
  const methodMap = new Map<string, Acc>();
  const categoryMap = new Map<string, Acc>();
  const feeItemMap = new Map<string, Acc>();
  const doctorReceived = new Map<string, RevenueReceivedDetail[]>();
  const methodReceived = new Map<string, RevenueReceivedDetail[]>();
  const categoryReceived = new Map<string, RevenueReceivedDetail[]>();
  const feeItemReceived = new Map<string, RevenueReceivedDetail[]>();
  const categoryReceivable = new Map<string, RevenueReceivableDetail[]>();
  const feeItemReceivable = new Map<string, RevenueReceivableDetail[]>();

  for (const order of periodOrders) {
    const paid = paidTotal(order);
    const owed = roundMoney(Math.max(0, order.receivable - paid));
    for (const item of order.items) {
      const fee = resolveFee(item.name, item.feeItemId);
      addAcc(categoryMap, fee.category, { receivable: item.amount });
      addAcc(feeItemMap, fee.item, { receivable: item.amount });
      const row: RevenueReceivableDetail = {
        orderId: order.id,
        chargeDate: order.chargeDate,
        patientId: order.patientId,
        patientName: order.patientName,
        items: orderItems(order),
        amount: roundMoney(item.amount),
        paid: roundMoney(paid),
        owed,
      };
      pushDetail(categoryReceivable, fee.category, row);
      pushDetail(feeItemReceivable, fee.item, row);
    }
  }

  for (const { order, payment } of periodPayments) {
    const collection = order.chargeDate < from ? "prior" : "period";
    const base: RevenueReceivedDetail = {
      paymentId: payment.id,
      paidAt: payment.paidAt,
      amount: roundMoney(payment.amount),
      method: payment.method,
      doctor: payment.doctor,
      orderId: order.id,
      patientId: order.patientId,
      patientName: order.patientName,
      chargeDate: order.chargeDate,
      items: orderItems(order),
      collection,
    };
    addAcc(doctorMap, payment.doctor, { received: payment.amount });
    addAcc(methodMap, payment.method, { received: payment.amount });
    pushDetail(doctorReceived, payment.doctor, base);
    pushDetail(methodReceived, payment.method, base);

    const shares = allocateReceived(payment.amount, order.items);
    if (!shares.length) {
      addAcc(categoryMap, "其他", { received: payment.amount });
      addAcc(feeItemMap, "未分类", { received: payment.amount });
      pushDetail(categoryReceived, "其他", base);
      pushDetail(feeItemReceived, "未分类", base);
      continue;
    }
    for (const { item, share } of shares) {
      if (share === 0) continue;
      const fee = resolveFee(item.name, item.feeItemId);
      addAcc(categoryMap, fee.category, { received: share });
      addAcc(feeItemMap, fee.item, { received: share });
      const row = { ...base, amount: share };
      pushDetail(categoryReceived, fee.category, row);
      pushDetail(feeItemReceived, fee.item, row);
    }
  }

  const bucketKeyOf = (date: string): string => {
    if (granularity === "month") return date.slice(0, 7);
    if (granularity === "week") return weekStart(date);
    return date;
  };
  const points: {
    key: string;
    label: string;
    received: number;
    receivable: number;
    orderCount: number;
  }[] = [];
  const pointByKey = new Map<string, (typeof points)[number]>();

  let cursor =
    granularity === "week"
      ? dayjs(weekStart(from))
      : granularity === "month"
        ? dayjs(from).startOf("month")
        : dayjs(from);
  const end = dayjs(to);
  while (!cursor.isAfter(end, "day")) {
    const key =
      granularity === "month"
        ? cursor.format("YYYY-MM")
        : cursor.format("YYYY-MM-DD");
    const point = {
      key,
      label:
        granularity === "month"
          ? cursor.format("YYYY-MM")
          : cursor.format("MM-DD"),
      received: 0,
      receivable: 0,
      orderCount: 0,
    };
    points.push(point);
    pointByKey.set(key, point);
    cursor =
      granularity === "month"
        ? cursor.add(1, "month")
        : cursor.add(granularity === "week" ? 7 : 1, "day");
  }

  for (const order of periodOrders) {
    const point = pointByKey.get(bucketKeyOf(order.chargeDate));
    if (!point) continue;
    point.receivable += order.receivable;
    point.orderCount += 1;
  }
  for (const { payment } of periodPayments) {
    const point = pointByKey.get(bucketKeyOf(payment.paidAt));
    if (!point) continue;
    point.received += payment.amount;
  }
  for (const point of points) {
    point.receivable = roundMoney(point.receivable);
    point.received = roundMoney(point.received);
  }

  const recentOrders = [...periodOrders]
    .sort((a, b) => b.chargeDate.localeCompare(a.chargeDate) || b.id - a.id)
    .slice(0, 20)
    .map((order) => {
      const paid = roundMoney(paidTotal(order));
      const owed = roundMoney(Math.max(0, order.receivable - paid));
      return {
        id: order.id,
        chargeDate: order.chargeDate,
        patientId: order.patientId,
        patientName: order.patientName,
        items: orderItems(order),
        receivable: roundMoney(order.receivable),
        paid,
        owed,
        state: owed > 0 ? ("owing" as const) : ("settled" as const),
      };
    });

  return {
    range: { from, to, days },
    granularity,
    summary: {
      received,
      periodCollected,
      priorCollected,
      receivable,
      outstanding,
      clinicOutstanding,
      owingOrderCount: owingOrders.length,
      owingPatientCount: owingPatientIds.size,
      orderCount: periodOrders.length,
      paymentCount: periodPayments.length,
      patientCount,
      averageTicket: patientCount ? roundMoney(received / patientCount) : 0,
    },
    trend: points,
    distributions: {
      doctor: toRows(doctorMap),
      method: toRows(methodMap),
      category: toRows(categoryMap),
      feeItem: toRows(feeItemMap),
    },
    details: {
      received: {
        doctor: toDetailRecord(doctorReceived),
        method: toDetailRecord(methodReceived),
        category: toDetailRecord(categoryReceived),
        feeItem: toDetailRecord(feeItemReceived),
      },
      receivable: {
        doctor: {},
        method: {},
        category: toDetailRecord(categoryReceivable),
        feeItem: toDetailRecord(feeItemReceivable),
      },
    },
    owingOrders,
    recentOrders,
  };
}
