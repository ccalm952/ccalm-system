export type RevenueGranularity = "day" | "week" | "month";

export type RevenueSummary = {
  /** 期间实收（按收费日期） */
  received: number;
  /** 期间开单、期间收到的金额 */
  periodCollected: number;
  /** 往期开单、期间补收的金额 */
  priorCollected: number;
  /** 期间开单应收（按开单日期） */
  receivable: number;
  /** 期间开单仍未收的金额 */
  outstanding: number;
  /** 诊所当前全部未结清金额 */
  clinicOutstanding: number;
  owingOrderCount: number;
  owingPatientCount: number;
  orderCount: number;
  paymentCount: number;
  patientCount: number;
  /** 客单价 = 期间实收 / 患者数 */
  averageTicket: number;
};

export type RevenueTrendPoint = {
  key: string;
  label: string;
  received: number;
  receivable: number;
  orderCount: number;
};

export type RevenueDistributionRow = {
  name: string;
  received: number;
  receivable: number;
};

export type RevenueOrder = {
  id: number;
  chargeDate: string;
  patientId: number;
  patientName: string;
  items: string[];
  receivable: number;
  paid: number;
  owed: number;
  state: "settled" | "owing";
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

export type RevenueDistributionKey =
  "doctor" | "method" | "category" | "feeItem";

export type RevenueReport = {
  range: { from: string; to: string; days: number };
  granularity: RevenueGranularity;
  summary: RevenueSummary;
  trend: RevenueTrendPoint[];
  distributions: Record<RevenueDistributionKey, RevenueDistributionRow[]>;
  details: {
    received: Record<
      RevenueDistributionKey,
      Record<string, RevenueReceivedDetail[]>
    >;
    receivable: Record<
      RevenueDistributionKey,
      Record<string, RevenueReceivableDetail[]>
    >;
  };
  owingOrders: RevenueOwingOrder[];
  recentOrders: RevenueOrder[];
};
