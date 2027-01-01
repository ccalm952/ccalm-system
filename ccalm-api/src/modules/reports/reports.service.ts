import { BadRequestException, Injectable } from "@nestjs/common";
import dayjs from "dayjs";

import { PrismaService } from "../../prisma/prisma.service";
import type { RevenueGranularity } from "./dto/revenue-query.dto";
import { buildRevenueReport } from "./reports.revenue";

/** 单次查询最长区间（天），避免一次拉过多数据 */
const MAX_RANGE_DAYS = 1100;

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async revenue(from: string, to: string, granularity: RevenueGranularity) {
    const start = dayjs(from);
    const end = dayjs(to);
    if (!start.isValid() || !end.isValid()) {
      throw new BadRequestException("日期无效");
    }
    if (end.isBefore(start, "day")) {
      throw new BadRequestException("结束日期不能早于开始日期");
    }
    const days = end.diff(start, "day") + 1;
    if (days > MAX_RANGE_DAYS) {
      throw new BadRequestException("查询区间过长，请缩小到3年以内");
    }

    const [orders, feeItems] = await Promise.all([
      this.prisma.chargeOrder.findMany({
        where: { status: { not: "void" } },
        select: {
          id: true,
          patientId: true,
          patient: { select: { name: true } },
          chargeDate: true,
          receivable: true,
          items: { select: { name: true, amount: true, feeItemId: true } },
          payments: {
            select: {
              id: true,
              amount: true,
              method: true,
              doctor: true,
              paidAt: true,
            },
          },
        },
      }),
      this.prisma.feeItem.findMany({
        select: {
          id: true,
          name: true,
          category: { select: { name: true } },
        },
      }),
    ]);

    return buildRevenueReport({
      from,
      to,
      granularity,
      asOf: dayjs().format("YYYY-MM-DD"),
      orders: orders.map((order) => ({
        id: order.id,
        patientId: order.patientId,
        patientName: order.patient.name,
        chargeDate: order.chargeDate,
        receivable: order.receivable,
        items: order.items,
        payments: order.payments,
      })),
      feeItems: feeItems.map((item) => ({
        id: item.id,
        name: item.name,
        category: item.category.name,
      })),
    });
  }
}
