import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";

import { PrismaService } from "../../prisma/prisma.service";
import {
  SAME_DAY_VISIT_MESSAGE,
  assertNoOccupyingAppointment,
  assertNoSameDayRecord,
  assertNoSameDayVisit,
  findOccupyingAppointment,
} from "../../common/same-day-clinic";
import { SaveVisitDto } from "./dto/save-visit.dto";

@Injectable()
export class VisitsService {
  constructor(private readonly prisma: PrismaService) {}

  private toData(dto: SaveVisitDto) {
    return {
      visitDate: dto.visitDate,
      startTime: dto.startTime ?? "",
      endTime: dto.endTime ?? "",
      kind: dto.kind,
      status: dto.status,
      doctor: dto.doctor?.trim() ?? "",
      remark: dto.remark?.trim() ?? "",
    };
  }

  async list(patientId: number) {
    const rows = await this.prisma.patientVisit.findMany({
      where: { patientId },
      include: {
        medicalRecords: { select: { id: true, type: true, nurse: true } },
        chargeOrders: {
          select: {
            id: true,
            isCourse: true,
            status: true,
            receivable: true,
            payments: { select: { amount: true } },
          },
        },
        chargePayments: { select: { amount: true } },
        appointment: { select: { id: true } },
      },
      orderBy: [{ visitDate: "desc" }, { startTime: "desc" }, { id: "desc" }],
    });
    return rows.map((v) => ({
      id: v.id,
      patientId: v.patientId,
      visitDate: v.visitDate,
      startTime: v.startTime,
      endTime: v.endTime,
      kind: v.kind,
      status: v.status,
      doctor: v.doctor,
      /** 就诊表无护士字段；有关联病历时取病历配台（只认全角逗号） */
      nurse: (() => {
        const raw =
          v.medicalRecords.map((r) => r.nurse.trim()).find(Boolean) ?? "";
        if (!raw) return "";
        return raw
          .split("，")
          .map((s) => s.trim())
          .filter(Boolean)
          .join("，");
      })(),
      remark: v.remark,
      items: v.items,
      source: v.source,
      isPending: v.isPending,
      arrivedAt: v.arrivedAt?.toISOString() ?? null,
      completedAt: v.completedAt?.toISOString() ?? null,
      medicalRecordIds: v.medicalRecords.map((r) => r.id),
      chargeOrderIds: v.chargeOrders.map((c) => c.id),
      paidAmount: v.chargePayments.reduce((sum, p) => sum + p.amount, 0),
      ...(() => {
        const course = v.chargeOrders.find(
          (o) => o.isCourse && o.status !== "void",
        );
        if (!course) return { receivable: null, coursePaid: null, owed: null };
        const coursePaid = course.payments.reduce(
          (sum, p) => sum + p.amount,
          0,
        );
        return {
          receivable: course.receivable,
          coursePaid,
          owed: Math.round((course.receivable - coursePaid) * 100) / 100,
        };
      })(),
      appointmentId: v.appointment?.id ?? null,
    }));
  }

  async create(dto: SaveVisitDto) {
    const patient = await this.prisma.patient.findUnique({
      where: { id: dto.patientId },
    });
    if (!patient) throw new NotFoundException("患者不存在");
    // 患者详情页「新建就诊」= 已到店，补到店时间；已完成的状态同时记完成时间
    const now = new Date();
    const v = await this.prisma.$transaction(async (tx) => {
      await assertNoSameDayVisit(tx, dto.patientId, dto.visitDate);
      const appointment = await findOccupyingAppointment(
        tx,
        dto.patientId,
        dto.visitDate,
      );
      const visit = await tx.patientVisit.create({
        data: {
          patientId: dto.patientId,
          ...this.toData(dto),
          completedAt: dto.status === "completed" ? now : null,
        },
      });
      if (appointment) {
        if (appointment.visitId != null) {
          throw new BadRequestException(SAME_DAY_VISIT_MESSAGE);
        }
        await tx.appointment.update({
          where: { id: appointment.id },
          data: {
            visitId: visit.id,
            visitDate: visit.visitDate,
            startTime: visit.startTime,
            endTime: visit.endTime,
            kind: visit.kind,
            status: visit.status === "completed" ? "completed" : "booked",
            doctor: visit.doctor,
            remark: visit.remark,
            completedAt: visit.completedAt,
          },
        });
        return visit;
      }
      await tx.appointment.create({
        data: {
          patientId: dto.patientId,
          visitId: visit.id,
          visitDate: visit.visitDate,
          startTime: visit.startTime,
          endTime: visit.endTime,
          kind: visit.kind,
          status: visit.status === "completed" ? "completed" : "booked",
          doctor: visit.doctor,
          remark: visit.remark,
          items: visit.items,
          source: "walk_in",
          createdById: visit.createdById,
          completedAt: visit.completedAt,
        },
      });
      return visit;
    });
    return { id: v.id };
  }

  async update(id: number, dto: SaveVisitDto) {
    const existing = await this.prisma.patientVisit.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException("就诊记录不存在");
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      if (dto.visitDate !== existing.visitDate) {
        await assertNoSameDayVisit(tx, existing.patientId, dto.visitDate, id);
        const linked = await tx.appointment.findUnique({
          where: { visitId: id },
          select: { id: true },
        });
        await assertNoOccupyingAppointment(
          tx,
          existing.patientId,
          dto.visitDate,
          linked?.id,
        );
        await assertNoSameDayRecord(tx, existing.patientId, dto.visitDate);
      }
      const visit = await tx.patientVisit.update({
        where: { id },
        data: {
          ...this.toData(dto),
          completedAt:
            dto.status === "completed"
              ? (existing.completedAt ?? now)
              : dto.status === "booked"
                ? null
                : existing.completedAt,
        },
      });
      await tx.appointment.updateMany({
        where: { visitId: id },
        data: {
          visitDate: visit.visitDate,
          startTime: visit.startTime,
          endTime: visit.endTime,
          kind: visit.kind,
          doctor: visit.doctor,
          remark: visit.remark,
          items: visit.items,
          status: visit.status === "completed" ? "completed" : "booked",
          completedAt: visit.completedAt,
        },
      });
      if (
        visit.visitDate !== existing.visitDate ||
        visit.startTime !== existing.startTime
      ) {
        await tx.medicalRecord.updateMany({
          where: { visitId: id },
          data: { visitDate: visit.visitDate, visitTime: visit.startTime },
        });
        await tx.chargeOrder.updateMany({
          where: { isCourse: true, record: { visitId: id } },
          data: { chargeDate: visit.visitDate },
        });
        await tx.labCase.updateMany({
          where: {
            impressRecord: { visitId: id },
            status: { not: "cancelled" },
          },
          data: { impressedAt: visit.visitDate },
        });
        await tx.labCase.updateMany({
          where: { seatedRecord: { visitId: id }, status: "seated" },
          data: { seatedAt: visit.visitDate },
        });
      }
    });
    return { ok: true };
  }

  /** 有病历或收费的就诊不能删除 */
  async remove(id: number) {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.patientVisit.findUnique({
        where: { id },
        select: {
          _count: {
            select: {
              medicalRecords: true,
              chargeOrders: true,
              chargePayments: true,
            },
          },
        },
      });
      if (!existing) throw new NotFoundException("就诊记录不存在");
      const count = existing._count;
      if (count.medicalRecords > 0) {
        throw new BadRequestException("该就诊已有病历，不能删除");
      }
      if (count.chargeOrders > 0 || count.chargePayments > 0) {
        throw new BadRequestException("该就诊已关联收费，不能删除");
      }
      await tx.appointment.deleteMany({ where: { visitId: id } });
      await tx.patientVisit.delete({ where: { id } });
    });
    return { ok: true };
  }
}
