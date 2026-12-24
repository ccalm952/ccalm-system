import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import dayjs from "dayjs";

import { PrismaService } from "../../prisma/prisma.service";
import { fromMinutes, toMinutes } from "../appointments/appointment-options";
import {
  chargeItemAmount,
  chargeState,
  roundMoney,
  sumMoney,
} from "./charge-calc";
import {
  courseChargeItems,
  courseChargeItemsChanged,
  courseChargeItemsEqual,
} from "./course-charge";
import {
  AddChargePaymentDto,
  SaveChargeOrderDto,
  UpdateChargeOrderDto,
  UpdateChargePaymentVisitDto,
} from "./dto/charge.dto";

const orderInclude = {
  items: { orderBy: { id: "asc" } },
  payments: {
    orderBy: [{ paidAt: "asc" }, { id: "asc" }],
    include: { visit: { select: { visitDate: true, kind: true } } },
  },
} satisfies Prisma.ChargeOrderInclude;

type OrderWithDetail = Prisma.ChargeOrderGetPayload<{
  include: typeof orderInclude;
}>;

function mapOrder(o: OrderWithDetail, planDirty = false) {
  const paid = sumMoney(o.payments.map((p) => p.amount));
  return {
    id: o.id,
    patientId: o.patientId,
    visitId: o.visitId,
    isCourse: o.isCourse,
    planDirty,
    chargeDate: o.chargeDate,
    status: o.status,
    state: chargeState(o.status, o.receivable, paid),
    receivable: o.receivable,
    paid,
    owed: o.status === "void" ? 0 : roundMoney(o.receivable - paid),
    remark: o.remark,
    items: o.items.map((i) => ({
      id: i.id,
      feeItemId: i.feeItemId,
      name: i.name,
      teeth: i.teeth,
      unitPrice: i.unitPrice,
      quantity: i.quantity,
      amount: i.amount,
    })),
    payments: o.payments.map((p) => ({
      id: p.id,
      amount: p.amount,
      method: p.method,
      doctor: p.doctor,
      paidAt: p.paidAt,
      visitId: p.visitId,
      visitDate: p.visit?.visitDate ?? null,
      visitKind: p.visit?.kind ?? null,
    })),
  };
}

@Injectable()
export class ChargesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(patientId: number) {
    const rows = await this.prisma.chargeOrder.findMany({
      where: { patientId },
      include: orderInclude,
      orderBy: [{ chargeDate: "desc" }, { id: "desc" }],
    });
    const dirtyIds = await this.dirtyCourseOrderIds(patientId, rows);
    const orders = rows.map((row) => mapOrder(row, dirtyIds.has(row.id)));
    const active = orders.filter((o) => o.status !== "void");
    return {
      summary: {
        receivable: sumMoney(active.map((o) => o.receivable)),
        paid: sumMoney(active.map((o) => o.paid)),
        owed: sumMoney(active.map((o) => o.owed)),
      },
      orders,
    };
  }

  private async dirtyCourseOrderIds(
    patientId: number,
    orders: OrderWithDetail[],
  ): Promise<Set<number>> {
    const dirtyIds = new Set<number>();
    const visitIds = [
      ...new Set(
        orders
          .filter((o) => o.isCourse && o.status !== "void" && o.visitId != null)
          .map((o) => o.visitId as number),
      ),
    ];
    if (!visitIds.length) return dirtyIds;

    const records = await this.prisma.medicalRecord.findMany({
      where: {
        patientId,
        visitId: { in: visitIds },
        type: { in: ["first", "orthoFirst"] },
      },
      include: {
        planItems: {
          orderBy: { sort: "asc" },
          include: { lines: { orderBy: { sort: "asc" } } },
        },
      },
      orderBy: { id: "asc" },
    });
    const recordByVisit = new Map<number, (typeof records)[number]>();
    for (const record of records) {
      if (record.visitId != null && !recordByVisit.has(record.visitId)) {
        recordByVisit.set(record.visitId, record);
      }
    }

    for (const order of orders) {
      if (!order.isCourse || order.status === "void" || order.visitId == null) {
        continue;
      }
      const record = recordByVisit.get(order.visitId);
      if (!record) continue;
      const expected = courseChargeItems(record.planItems).items;
      if (!courseChargeItemsEqual(expected, order.items)) {
        dirtyIds.add(order.id);
      }
    }
    return dirtyIds;
  }

  /** 项目名称取自收费项目目录；未关联目录的项目只能是原单里已有的 */
  private async itemsData(
    dto: Pick<SaveChargeOrderDto, "items">,
    existingNames: string[] = [],
  ) {
    const ids = [
      ...new Set(
        dto.items.flatMap((i) => (i.feeItemId != null ? [i.feeItemId] : [])),
      ),
    ];
    const feeItems = await this.prisma.feeItem.findMany({
      where: { id: { in: ids } },
    });
    const byId = new Map(feeItems.map((f) => [f.id, f]));
    const items = dto.items.map((i) => {
      let name = i.name.trim();
      if (i.feeItemId != null) {
        const feeItem = byId.get(i.feeItemId);
        if (!feeItem) throw new BadRequestException("收费项目不存在");
        name = feeItem.name;
      } else if (!existingNames.includes(name)) {
        throw new BadRequestException("请从收费项目中选择");
      }
      return {
        feeItemId: i.feeItemId ?? null,
        name,
        teeth: i.teeth?.trim() ?? "",
        unitPrice: roundMoney(i.unitPrice),
        quantity: i.quantity,
        amount: chargeItemAmount(i.unitPrice, i.quantity),
      };
    });
    return { items, receivable: sumMoney(items.map((i) => i.amount)) };
  }

  private async checkVisit(patientId: number, visitId?: number | null) {
    if (visitId == null) return null;
    const visit = await this.prisma.patientVisit.findUnique({
      where: { id: visitId },
    });
    if (!visit || visit.patientId !== patientId) {
      throw new BadRequestException("关联的就诊不存在");
    }
    return visitId;
  }

  /** 收费必须挂到已有就诊，或按收费日期新建一条已完成就诊 */
  private async resolvePaymentVisit(
    tx: Prisma.TransactionClient,
    patientId: number,
    dto: {
      visitId?: number | null;
      createVisit?: boolean;
      visitDate?: string;
      visitTime?: string;
    },
    doctor: string,
  ): Promise<number> {
    if (dto.createVisit) {
      const visitDate = dto.visitDate ?? dayjs().format("YYYY-MM-DD");
      const startTime =
        dto.visitTime ??
        (visitDate === dayjs().format("YYYY-MM-DD")
          ? dayjs().format("HH:mm")
          : "");
      const endTime = startTime ? fromMinutes(toMinutes(startTime) + 30) : "";
      const hasInitial = await tx.medicalRecord.findFirst({
        where: {
          patientId,
          type: { in: ["first", "orthoFirst"] },
        },
        select: { id: true },
      });
      const kind = hasInitial ? "return" : "first";
      const now = new Date();
      const visit = await tx.patientVisit.create({
        data: {
          patientId,
          visitDate,
          startTime,
          endTime,
          kind,
          status: "completed",
          doctor,
          completedAt: now,
          remark: "由收费创建",
        },
      });
      await tx.appointment.create({
        data: {
          patientId,
          visitId: visit.id,
          visitDate,
          startTime,
          endTime,
          kind,
          status: "completed",
          doctor,
          remark: "由收费创建",
          source: "walk_in",
          completedAt: now,
        },
      });
      return visit.id;
    }
    if (dto.visitId == null) {
      throw new BadRequestException("请选择关联就诊或新建就诊");
    }
    const visit = await tx.patientVisit.findUnique({
      where: { id: dto.visitId },
    });
    if (!visit || visit.patientId !== patientId) {
      throw new BadRequestException("关联的就诊不存在");
    }
    return visit.id;
  }

  async create(dto: SaveChargeOrderDto) {
    const patient = await this.prisma.patient.findUnique({
      where: { id: dto.patientId },
    });
    if (!patient) throw new NotFoundException("患者不存在");
    const { items, receivable } = await this.itemsData(dto);
    const paidAmount = roundMoney(dto.paidAmount ?? 0);
    if (paidAmount > receivable) {
      throw new BadRequestException("实收不能超过应收");
    }
    if (paidAmount > 0 && !dto.createVisit && dto.visitId == null) {
      throw new BadRequestException("收费必须关联就诊或新建就诊");
    }
    const order = await this.prisma.$transaction(async (tx) => {
      const visitId = dto.createVisit
        ? await this.resolvePaymentVisit(
            tx,
            dto.patientId,
            { createVisit: true, visitDate: dto.chargeDate },
            dto.doctor?.trim() ?? "",
          )
        : await this.checkVisit(dto.patientId, dto.visitId);
      return tx.chargeOrder.create({
        data: {
          patientId: dto.patientId,
          visitId,
          chargeDate: dto.chargeDate,
          remark: dto.remark?.trim() ?? "",
          receivable,
          items: { create: items },
          payments:
            paidAmount > 0
              ? {
                  create: {
                    amount: paidAmount,
                    method: dto.payMethod?.trim() ?? "",
                    paidAt: dto.chargeDate,
                    visitId,
                  },
                }
              : undefined,
        },
        include: orderInclude,
      });
    });
    return mapOrder(order);
  }

  private async courseRecord(recordId: number) {
    const record = await this.prisma.medicalRecord.findUnique({
      where: { id: recordId },
      include: {
        planItems: {
          orderBy: { sort: "asc" },
          include: { lines: { orderBy: { sort: "asc" } } },
        },
      },
    });
    if (!record) throw new NotFoundException("病历不存在");
    if (record.type !== "first" && record.type !== "orthoFirst") {
      throw new BadRequestException("只有初诊病历可以生成治疗收费单");
    }
    return record;
  }

  /** 以初诊病历为一个治疗，按治疗计划报价生成一张收费单；后续只分次收费 */
  async createForCourse(recordId: number) {
    const record = await this.courseRecord(recordId);
    if (record.visitId == null) {
      throw new BadRequestException(
        "初诊病历还没有关联就诊，不能生成治疗收费单",
      );
    }
    const existing = await this.prisma.chargeOrder.findFirst({
      where: {
        visitId: record.visitId,
        isCourse: true,
        status: { not: "void" },
      },
    });
    if (existing) throw new BadRequestException("该治疗已生成收费单");
    const { items, unquotedCount, receivable } = courseChargeItems(
      record.planItems,
    );
    if (!items.length) {
      throw new BadRequestException("治疗计划还没有报价，请先填写单价");
    }
    const order = await this.prisma.chargeOrder.create({
      data: {
        patientId: record.patientId,
        visitId: record.visitId,
        isCourse: true,
        chargeDate: await this.initialVisitDate(record.visitId),
        receivable,
        items: { create: items },
      },
      include: orderInclude,
    });
    return { order: mapOrder(order), unquotedCount };
  }
  async syncForCourse(recordId: number) {
    const record = await this.courseRecord(recordId);
    if (record.visitId == null) {
      throw new BadRequestException("初诊病历还没有关联就诊，不能同步收费单");
    }
    const order = await this.prisma.chargeOrder.findFirst({
      where: {
        visitId: record.visitId,
        isCourse: true,
        status: { not: "void" },
      },
      include: orderInclude,
      orderBy: { id: "desc" },
    });
    if (!order) throw new NotFoundException("该治疗还没有收费单");
    const { items, unquotedCount, receivable } = courseChargeItems(
      record.planItems,
    );
    if (!items.length) {
      throw new BadRequestException("治疗计划还没有报价，请先填写单价");
    }
    const paid = sumMoney(order.payments.map((p) => p.amount));
    if (receivable < paid) {
      throw new BadRequestException(
        "新总价低于已收金额，请先删除或调减已收费金额",
      );
    }
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.chargeItem.deleteMany({ where: { orderId: order.id } });
      return tx.chargeOrder.update({
        where: { id: order.id },
        data: { receivable, items: { create: items } },
        include: orderInclude,
      });
    });
    return { order: mapOrder(updated), unquotedCount };
  }
  /** 按就诊收费：找到该就诊对应的初诊病历，记到其治疗收费单上 */
  async collectByVisit(dto: {
    patientId: number;
    visitId: number;
    amount: number;
    method?: string;
    doctor?: string;
    paidAt: string;
  }) {
    const visit = await this.prisma.patientVisit.findFirst({
      where: { id: dto.visitId, patientId: dto.patientId },
    });
    if (!visit) throw new NotFoundException("就诊记录不存在");
    const initial = await this.resolveInitialRecord(visit.id);
    if (!initial) {
      throw new BadRequestException("该就诊没有关联初诊病历，不能收费");
    }
    if (initial.visitId == null) {
      throw new BadRequestException("初诊病历还没有关联就诊，不能收费");
    }
    let order = await this.prisma.chargeOrder.findFirst({
      where: {
        visitId: initial.visitId,
        isCourse: true,
        status: { not: "void" },
      },
      include: orderInclude,
      orderBy: { id: "desc" },
    });
    if (!order) {
      const { items, unquotedCount, receivable } = courseChargeItems(
        initial.planItems,
      );
      if (!items.length) {
        throw new BadRequestException(
          unquotedCount > 0
            ? "治疗计划还没有报价，请先填写单价"
            : "初诊病历还没有治疗计划，不能收费",
        );
      }
      order = await this.prisma.chargeOrder.create({
        data: {
          patientId: dto.patientId,
          visitId: initial.visitId,
          isCourse: true,
          chargeDate: await this.initialVisitDate(initial.visitId),
          receivable,
          items: { create: items },
        },
        include: orderInclude,
      });
    }
    const paid = sumMoney(order.payments.map((p) => p.amount));
    const owed = roundMoney(order.receivable - paid);
    if (dto.amount > owed) {
      throw new BadRequestException("收费金额不能超过欠费");
    }
    const doctor = dto.doctor?.trim() || visit.doctor;
    if (!doctor) {
      throw new BadRequestException("请选择收费医生");
    }
    const updated = await this.prisma.chargeOrder.update({
      where: { id: order.id },
      data: {
        payments: {
          create: {
            amount: dto.amount,
            method: dto.method?.trim() ?? "",
            doctor,
            paidAt: dto.paidAt,
            visitId: visit.id,
          },
        },
      },
      include: orderInclude,
    });
    return { order: mapOrder(updated) };
  }

  /** 就诊对应的初诊病历：初诊本身或复诊计划关联的初诊 */
  private async resolveInitialRecord(visitId: number) {
    const direct = await this.prisma.medicalRecord.findFirst({
      where: {
        visitId,
        type: { in: ["first", "orthoFirst"] },
      },
      include: {
        planItems: {
          orderBy: { sort: "asc" },
          include: { lines: { orderBy: { sort: "asc" } } },
        },
      },
      orderBy: { id: "asc" },
    });
    if (direct) return direct;
    const follow = await this.prisma.medicalRecord.findFirst({
      where: { visitId, type: { in: ["return", "orthoReturn"] } },
      include: {
        planItemVisits: {
          include: {
            planItem: { select: { recordId: true } },
          },
          orderBy: { planItemId: "asc" },
        },
      },
      orderBy: { id: "asc" },
    });
    const recordId = follow?.planItemVisits[0]?.planItem.recordId;
    if (!recordId) return null;
    return this.prisma.medicalRecord.findUnique({
      where: { id: recordId },
      include: {
        planItems: {
          orderBy: { sort: "asc" },
          include: { lines: { orderBy: { sort: "asc" } } },
        },
      },
    });
  }
  private async initialVisitDate(visitId: number) {
    const visit = await this.prisma.patientVisit.findUnique({
      where: { id: visitId },
      select: { visitDate: true },
    });
    if (!visit) {
      throw new BadRequestException(
        "初诊病历还没有关联就诊，不能生成治疗收费单",
      );
    }
    return visit.visitDate;
  }

  private async findOrder(id: number) {
    const order = await this.prisma.chargeOrder.findUnique({
      where: { id },
      include: orderInclude,
    });
    if (!order) throw new NotFoundException("收费单不存在");
    return order;
  }

  async update(id: number, dto: UpdateChargeOrderDto) {
    const existing = await this.findOrder(id);
    if (existing.patientId !== dto.patientId) {
      throw new BadRequestException("收费单不属于该患者");
    }
    if (existing.status === "void") {
      throw new BadRequestException("已作废的收费单不能修改");
    }
    if (existing.isCourse) {
      if (dto.createVisit) {
        throw new BadRequestException("治疗收费单不能更改关联就诊");
      }
      if (dto.visitId !== undefined && dto.visitId !== existing.visitId) {
        throw new BadRequestException("治疗收费单不能更改关联就诊");
      }
      if (dto.items && courseChargeItemsChanged(dto.items, existing.items)) {
        throw new BadRequestException(
          "治疗收费单的项目请在治疗计划中修改后同步",
        );
      }
      if (dto.chargeDate !== existing.chargeDate) {
        throw new BadRequestException("治疗收费单的开单日期不能单独修改");
      }
      const order = await this.prisma.chargeOrder.update({
        where: { id },
        data: {
          remark: dto.remark?.trim() ?? "",
        },
        include: orderInclude,
      });
      return mapOrder(order);
    }
    if (!dto.items?.length) {
      const order = await this.prisma.chargeOrder.update({
        where: { id },
        data: { remark: dto.remark?.trim() ?? "" },
        include: orderInclude,
      });
      return mapOrder(order);
    }
    const { items, receivable } = await this.itemsData(
      { items: dto.items },
      existing.items.map((i) => i.name),
    );
    const paid = sumMoney(existing.payments.map((p) => p.amount));
    if (receivable < paid) {
      throw new BadRequestException("应收不能低于已收金额");
    }
    const order = await this.prisma.$transaction(async (tx) => {
      const visitId = dto.createVisit
        ? await this.resolvePaymentVisit(
            tx,
            dto.patientId,
            { createVisit: true, visitDate: dto.chargeDate },
            "",
          )
        : await this.checkVisit(dto.patientId, dto.visitId);
      await tx.chargeItem.deleteMany({ where: { orderId: id } });
      return tx.chargeOrder.update({
        where: { id },
        data: {
          visitId,
          chargeDate: dto.chargeDate,
          remark: dto.remark?.trim() ?? "",
          receivable,
          items: { create: items },
        },
        include: orderInclude,
      });
    });
    return mapOrder(order);
  }

  async addPayment(id: number, dto: AddChargePaymentDto) {
    const existing = mapOrder(await this.findOrder(id));
    if (existing.status === "void") {
      throw new BadRequestException("已作废的收费单不能收费");
    }
    const amount = roundMoney(dto.amount);
    if (amount > existing.owed) {
      throw new BadRequestException("收费金额不能超过欠费");
    }
    const doctor = dto.doctor.trim();
    if (!doctor) {
      throw new BadRequestException("请选择收费医生");
    }
    await this.prisma.$transaction(async (tx) => {
      const visitId = await this.resolvePaymentVisit(
        tx,
        existing.patientId,
        dto,
        doctor,
      );
      await tx.chargePayment.create({
        data: {
          orderId: id,
          amount,
          method: dto.method?.trim() ?? "",
          doctor,
          paidAt: dto.paidAt,
          visitId,
        },
      });
    });
    return mapOrder(await this.findOrder(id));
  }

  async updatePaymentVisit(
    orderId: number,
    paymentId: number,
    dto: UpdateChargePaymentVisitDto,
  ) {
    const order = await this.findOrder(orderId);
    if (order.status === "void") {
      throw new BadRequestException("已作废的收费单不能修改收费");
    }
    const payment = await this.prisma.chargePayment.findFirst({
      where: { id: paymentId, orderId },
      select: {
        id: true,
        doctor: true,
        amount: true,
        method: true,
        paidAt: true,
      },
    });
    if (!payment) throw new NotFoundException("收费明细不存在");
    const doctor =
      dto.doctor !== undefined ? dto.doctor.trim() : (payment.doctor ?? "");
    if (!doctor) {
      throw new BadRequestException("请选择收费医生");
    }
    const amount =
      dto.amount !== undefined ? roundMoney(dto.amount) : payment.amount;
    if (amount <= 0) {
      throw new BadRequestException("请填写收费金额");
    }
    const paidOthers = sumMoney(
      order.payments
        .filter((item) => item.id !== paymentId)
        .map((item) => item.amount),
    );
    if (amount > roundMoney(order.receivable - paidOthers)) {
      throw new BadRequestException("收费金额不能超过欠费");
    }
    const method =
      dto.method !== undefined ? dto.method.trim() : (payment.method ?? "");
    const paidAt = dto.paidAt ?? payment.paidAt;
    const updated = await this.prisma.$transaction(async (tx) => {
      const visitId = await this.resolvePaymentVisit(
        tx,
        order.patientId,
        dto,
        doctor,
      );
      await tx.chargePayment.update({
        where: { id: paymentId },
        data: { visitId, doctor, amount, method, paidAt },
      });
      return tx.chargeOrder.findUniqueOrThrow({
        where: { id: orderId },
        include: orderInclude,
      });
    });
    return mapOrder(updated);
  }

  async remove(id: number) {
    const existing = await this.findOrder(id);
    if (existing.payments.length) {
      throw new BadRequestException(
        "已有收费明细的收费单不能删除，请先删除收费明细",
      );
    }
    await this.prisma.chargeOrder.delete({ where: { id } });
    return { ok: true };
  }

  async removePayment(orderId: number, paymentId: number) {
    const order = await this.findOrder(orderId);
    if (order.status === "void") {
      throw new BadRequestException("已作废的收费单不能删除收费");
    }
    const payment = order.payments.find((item) => item.id === paymentId);
    if (!payment) throw new NotFoundException("收费明细不存在");
    await this.prisma.$transaction(async (tx) => {
      await tx.chargePayment.delete({ where: { id: paymentId } });
      if (payment.visitId == null) return;
      const visit = await tx.patientVisit.findUnique({
        where: { id: payment.visitId },
        select: {
          id: true,
          remark: true,
          medicalRecords: { select: { id: true }, take: 1 },
          chargeOrders: { select: { id: true }, take: 1 },
          chargePayments: { select: { id: true }, take: 1 },
        },
      });
      if (
        !visit ||
        visit.remark !== "由收费创建" ||
        visit.medicalRecords.length ||
        visit.chargeOrders.length ||
        visit.chargePayments.length
      ) {
        return;
      }
      await tx.appointment.deleteMany({ where: { visitId: visit.id } });
      await tx.patientVisit.delete({ where: { id: visit.id } });
    });
    return mapOrder(await this.findOrder(orderId));
  }
}
