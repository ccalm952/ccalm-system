import { describe, expect, it } from "vitest";

import {
  allocateReceived,
  buildRevenueReport,
  type RevenueOrderInput,
} from "./reports.revenue";

const feeItems = [
  { id: 1, name: "种植体", category: "种植" },
  { id: 2, name: "牙冠", category: "修复" },
];

function order(
  partial: Partial<RevenueOrderInput> &
    Pick<RevenueOrderInput, "id" | "chargeDate" | "receivable">,
): RevenueOrderInput {
  return {
    patientId: partial.patientId ?? partial.id,
    patientName: partial.patientName ?? `患者${partial.id}`,
    items: partial.items ?? [
      { name: "种植体", amount: partial.receivable, feeItemId: 1 },
    ],
    payments: partial.payments ?? [],
    ...partial,
  };
}

describe("allocateReceived", () => {
  it("按项目金额分摊，尾差落在最后一项", () => {
    const shares = allocateReceived(100, [
      { name: "种植体", amount: 70, feeItemId: 1 },
      { name: "牙冠", amount: 30, feeItemId: 2 },
    ]);
    expect(shares.map((row) => row.share)).toEqual([70, 30]);
    expect(shares.reduce((sum, row) => sum + row.share, 0)).toBe(100);
  });
});

describe("buildRevenueReport", () => {
  const report = buildRevenueReport({
    from: "2026-12-01",
    to: "2026-12-31",
    granularity: "day",
    asOf: "2027-01-01",
    feeItems,
    orders: [
      order({
        id: 1,
        patientId: 11,
        chargeDate: "2026-12-10",
        receivable: 1000,
        payments: [
          {
            id: 101,
            amount: 400,
            method: "微信",
            doctor: "胡芊芊",
            paidAt: "2026-12-10",
          },
        ],
      }),
      order({
        id: 2,
        patientId: 22,
        chargeDate: "2026-11-03",
        receivable: 800,
        payments: [
          {
            id: 201,
            amount: 300,
            method: "现金",
            doctor: "骆群鸿",
            paidAt: "2026-11-03",
          },
          {
            id: 202,
            amount: 200,
            method: "微信",
            doctor: "骆群鸿",
            paidAt: "2026-12-03",
          },
        ],
      }),
      order({
        id: 3,
        patientId: 33,
        chargeDate: "2026-06-01",
        receivable: 500,
        items: [
          { name: "种植体", amount: 300, feeItemId: 1 },
          { name: "牙冠", amount: 200, feeItemId: 2 },
        ],
        payments: [],
      }),
    ],
  });

  it("实收拆成本期收款和收欠费", () => {
    expect(report.summary.received).toBe(600);
    expect(report.summary.periodCollected).toBe(400);
    expect(report.summary.priorCollected).toBe(200);
    expect(report.summary.receivable).toBe(1000);
    expect(report.summary.outstanding).toBe(600);
  });

  it("当前欠费统计全部未结清收费单，并计算账龄", () => {
    expect(report.summary.clinicOutstanding).toBe(1400);
    expect(report.summary.owingOrderCount).toBe(3);
    expect(report.summary.owingPatientCount).toBe(3);
    expect(report.owingOrders.map((row) => row.id)).toEqual([3, 2, 1]);
    expect(report.owingOrders[0]?.agingDays).toBe(214);
    expect(report.owingOrders[1]?.owed).toBe(300);
  });

  it("构成明细能对上医生实收和项目应收", () => {
    expect(report.distributions.doctor).toEqual([
      { name: "胡芊芊", received: 400, receivable: 0 },
      { name: "骆群鸿", received: 200, receivable: 0 },
    ]);
    expect(report.details.received.doctor["胡芊芊"]).toHaveLength(1);
    expect(report.details.received.doctor["骆群鸿"]?.[0]?.collection).toBe(
      "prior",
    );
    expect(report.details.receivable.feeItem["种植体"]?.[0]?.amount).toBe(1000);
    expect(report.details.received.category["种植"]?.[0]?.amount).toBe(400);
  });
});
