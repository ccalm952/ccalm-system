import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import dayjs from "dayjs";

import { PrismaService } from "../../prisma/prisma.service";
import { PermissionsService } from "../../common/permissions/permissions.service";
import {
  assertNoOccupyingAppointment,
  assertNoSameDayVisit,
  findSameDayVisit,
} from "../../common/same-day-clinic";
import {
  APPOINTMENT_SOURCES,
  DEFAULT_DURATION,
  DURATION_OPTIONS,
  PENDING_REASONS,
  PENDING_REASON_LABELS,
  APPOINTMENT_STATUSES,
  APPOINTMENT_STATUS_LABELS,
  displayDoctor,
  hasOverlap,
  slotDurationError,
  fromMinutes,
  TIME_PATTERN,
  toMinutes,
} from "./appointment-options";
import { OPEN_VISIT_STATUSES } from "../visits/visit-options";
import { CreateAppointmentDto } from "./dto/create-appointment.dto";
import { UpdateAppointmentDto } from "./dto/update-appointment.dto";

const OPEN_STATUS = "booked";

type Actor = { userId: string };

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
  ) {}

  // ---------- 元数据 ----------

  async meta() {
    const users = await this.prisma.user.findMany({
      select: {
        displayName: true,
        roles: { select: { bookable: true, assistable: true } },
      },
      orderBy: { sortOrder: "asc" },
    });
    const doctors = [
      ...new Set(
        users
          .filter((u) => u.roles.some((r) => r.bookable))
          .map((u) => u.displayName),
      ),
    ];
    const nurses = [
      ...new Set(
        users
          .filter((u) => u.roles.some((r) => r.assistable))
          .map((u) => u.displayName),
      ),
    ];
    const categories = await this.prisma.appointmentCategory.findMany({
      where: { enabled: true },
      orderBy: [{ sort: "asc" }, { id: "asc" }],
      include: {
        items: {
          where: { enabled: true },
          orderBy: [{ sort: "asc" }, { id: "asc" }],
          select: { id: true, name: true, color: true },
        },
      },
    });
    const settings = await this.prisma.appointmentSettings.findUnique({
      where: { id: "global" },
      select: { workStart: true, workEnd: true },
    });
    return {
      workStart: fromMinutes(toMinutes(settings?.workStart ?? "08:30")),
      workEnd: fromMinutes(toMinutes(settings?.workEnd ?? "18:00")),
      doctors,
      nurses,
      items: categories.map((c) => ({
        id: c.id,
        name: c.name,
        items: c.items,
      })),
      durations: DURATION_OPTIONS,
      defaultDuration: DEFAULT_DURATION,
      statuses: APPOINTMENT_STATUSES,
      statusLabels: APPOINTMENT_STATUS_LABELS,
      pendingReasons: PENDING_REASONS.map((key) => ({
        key,
        label: PENDING_REASON_LABELS[key],
      })),
      sources: APPOINTMENT_SOURCES,
    };
  }

  async settings() {
    const row = await this.prisma.appointmentSettings.findUnique({
      where: { id: "global" },
    });
    return {
      workStart: fromMinutes(toMinutes(row?.workStart ?? "08:30")),
      workEnd: fromMinutes(toMinutes(row?.workEnd ?? "18:00")),
    };
  }

  async updateSettings(input: { workStart?: string; workEnd?: string }) {
    const workStart = input.workStart ?? "08:30";
    const workEnd = input.workEnd ?? "18:00";
    if (!TIME_PATTERN.test(workStart) || !TIME_PATTERN.test(workEnd)) {
      throw new BadRequestException("时间格式应为 HH:mm");
    }
    if (toMinutes(workStart) >= toMinutes(workEnd)) {
      throw new BadRequestException("上班时间必须早于下班时间");
    }
    await this.prisma.appointmentSettings.upsert({
      where: { id: "global" },
      create: { id: "global", workStart, workEnd },
      update: { workStart, workEnd },
    });
    return this.settings();
  }
  // ---------- 看板 ----------

  async board(query: {
    from?: string;
    to?: string;
    doctorIds?: string;
    statuses?: string;
  }) {
    const from = query.from || dayjs().format("YYYY-MM-DD");
    const to = query.to || dayjs(from).add(6, "day").format("YYYY-MM-DD");
    if (to < from) throw new BadRequestException("结束日期不能早于开始日期");
    if (dayjs(to).diff(dayjs(from), "day") > 62) {
      throw new BadRequestException("时间范围最多62天");
    }
    const statuses = query.statuses
      ? query.statuses.split(",").filter((s) => s && s !== "all")
      : [...APPOINTMENT_STATUSES];
    const doctorNames = query.doctorIds
      ? query.doctorIds.split(",").filter(Boolean)
      : [];

    const rows = await this.prisma.appointment.findMany({
      where: {
        visitDate: { gte: from, lte: to },
        status: { in: statuses },
      },
      include: {
        patient: {
          select: {
            name: true,
            chartNo: true,
            gender: true,
            age: true,
            phone: true,
          },
        },
        // 展示时以实际接诊医生为准，见 displayDoctor
        visit: { select: { doctor: true } },
      },
      orderBy: [{ visitDate: "asc" }, { startTime: "asc" }, { id: "asc" }],
    });

    const mapped = rows.map((v) => ({
      id: v.id,
      patientId: v.patientId,
      patientName: v.patient.name,
      chartNo: v.patient.chartNo,
      gender: v.patient.gender,
      age: v.patient.age,
      phone: v.patient.phone,
      visitDate: v.visitDate,
      startTime: v.startTime,
      endTime: v.endTime,
      doctor: displayDoctor(v.doctor, v.visit?.doctor),
      kind: v.kind,
      status: v.status,
      items: v.items,
      isPending: v.isPending,
      pendingReason: v.pendingReason,
      remark: v.remark,
      createdById: v.createdById,
      visitId: v.visitId,
      source: v.source,
    }));

    // 医生筛选按展示用医生来，避免筛「吴介尘」时漏掉显示为吴介尘、预约上却存了别人的卡片
    const appointments = doctorNames.length
      ? mapped.filter((a) => doctorNames.includes(a.doctor))
      : mapped;

    const days: {
      date: string;
      counts: Record<string, number>;
    }[] = [];
    for (let d = dayjs(from); !d.isAfter(dayjs(to)); d = d.add(1, "day")) {
      const date = d.format("YYYY-MM-DD");
      const dayRows = appointments.filter((a) => a.visitDate === date);
      const counts: Record<string, number> = {};
      for (const s of APPOINTMENT_STATUSES) counts[s] = 0;
      for (const a of dayRows) counts[a.status] = (counts[a.status] ?? 0) + 1;
      days.push({ date, counts });
    }

    const doctors = (await this.meta()).doctors.map((name) => ({
      name,
      count: appointments.filter((a) => a.doctor === name).length,
    }));

    return { range: { from, to }, days, doctors, appointments };
  }

  /** 列表页：按日期区间 + 状态 + 医生 + 关键字筛，最多 1000 条 */

  /** 患者未来 90 天的预约（新建/修改预约时提示"已有预约"，避免重复排） */
  async upcoming(patientId: number) {
    const today = dayjs().format("YYYY-MM-DD");
    const to = dayjs().add(90, "day").format("YYYY-MM-DD");
    const rows = await this.prisma.appointment.findMany({
      where: {
        patientId,
        visitDate: { gte: today, lte: to },
        status: OPEN_STATUS,
      },
      orderBy: [{ visitDate: "asc" }, { startTime: "asc" }],
      take: 5,
    });
    return rows.map((v) => ({
      id: v.id,
      visitDate: v.visitDate,
      startTime: v.startTime,
      doctor: v.doctor,
      items: v.items,
      isPending: v.isPending,
    }));
  }
  async pending() {
    const rows = await this.prisma.appointment.findMany({
      where: { isPending: true, status: OPEN_STATUS },
      include: {
        patient: { select: { name: true, chartNo: true, phone: true } },
      },
      orderBy: [{ visitDate: "asc" }, { id: "asc" }],
    });
    return rows.map((v) => ({
      id: v.id,
      patientId: v.patientId,
      patientName: v.patient.name,
      chartNo: v.patient.chartNo,
      phone: v.patient.phone,
      visitDate: v.visitDate,
      doctor: v.doctor,
      items: v.items,
      pendingReason: v.pendingReason,
      expired: v.visitDate < dayjs().format("YYYY-MM-DD"),
      remark: v.remark,
    }));
  }

  // ---------- 校验 ----------

  private endTimeFor(startTime: string, durationMinutes: number): string {
    return fromMinutes(toMinutes(startTime) + durationMinutes);
  }

  private normalizeDuration(raw?: number): number {
    const duration = raw ?? DEFAULT_DURATION;
    if (!DURATION_OPTIONS.includes(duration as never)) {
      throw new BadRequestException("持续时间只能是15/30/45/60/90/120分钟");
    }
    return duration;
  }

  private assertSlotValid(startTime: string, endTime: string) {
    const error = slotDurationError(startTime, endTime);
    if (error) throw new BadRequestException(error);
  }

  private async assertTimeFree(params: {
    patientId: number;
    visitDate: string;
    startTime: string;
    endTime: string;
    doctor: string;
    excludeId?: number;
  }) {
    const { patientId, visitDate, startTime, endTime, excludeId } = params;
    const sameDay = await this.prisma.appointment.findMany({
      where: {
        visitDate,
        // 同一患者已完成也算占用；医生允许重叠
        status: { in: [OPEN_STATUS, "completed"] },
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      select: {
        id: true,
        patientId: true,
        startTime: true,
        endTime: true,
      },
    });

    const patientConflict = sameDay.find(
      (v) =>
        v.patientId === patientId &&
        hasOverlap(startTime, endTime, v.startTime, v.endTime),
    );
    if (patientConflict) {
      throw new BadRequestException("该患者当天这个时段已有预约");
    }
  }

  private async canEdit(actor: Actor, visit: { createdById: string | null }) {
    if (visit.createdById === actor.userId) return true;
    return await this.permissions.has(actor.userId, "appointment.edit_any");
  }

  // ---------- 写操作 ----------

  async create(dto: CreateAppointmentDto, actor: Actor) {
    const patient = await this.prisma.patient.findUnique({
      where: { id: dto.patientId },
      select: { id: true },
    });
    if (!patient) throw new NotFoundException("患者不存在");

    const isPending = dto.isPending ?? (!dto.doctor || !dto.startTime);
    const duration = this.normalizeDuration(dto.durationMinutes);
    let startTime = dto.startTime ?? "";
    let endTime = dto.endTime ?? "";

    if (!isPending) {
      if (!startTime || !TIME_PATTERN.test(startTime)) {
        throw new BadRequestException("请选择预约开始时间");
      }
      if (!dto.doctor) throw new BadRequestException("请选择预约医生");
      if (endTime) {
        if (!TIME_PATTERN.test(endTime) || endTime <= startTime) {
          throw new BadRequestException("结束时间必须晚于开始时间");
        }
      } else {
        endTime = this.endTimeFor(startTime, duration);
      }
      this.assertSlotValid(startTime, endTime);
      await this.assertTimeFree({
        patientId: dto.patientId,
        visitDate: dto.visitDate,
        startTime,
        endTime,
        doctor: dto.doctor,
      });
    } else {
      startTime = "";
      endTime = "";
    }

    const created = await this.prisma.$transaction(async (tx) => {
      await assertNoOccupyingAppointment(tx, dto.patientId, dto.visitDate);
      const visit = await findSameDayVisit(tx, dto.patientId, dto.visitDate);
      return tx.appointment.create({
        data: {
          patientId: dto.patientId,
          visitId: visit?.id ?? null,
          visitDate: dto.visitDate,
          startTime,
          endTime,
          kind: dto.kind ?? "return",
          status: visit?.status === "completed" ? "completed" : OPEN_STATUS,
          doctor: dto.doctor ?? "",
          items: dto.items ?? [],
          remark: dto.remark ?? "",
          isPending,
          pendingReason: isPending ? (dto.pendingReason ?? "patient_time") : "",
          source: dto.source ?? "manual",
          createdById: actor.userId,
        },
      });
    });
    return { id: created.id };
  }

  async update(id: number, dto: UpdateAppointmentDto, actor: Actor) {
    const existing = await this.prisma.appointment.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException("预约不存在");
    if (!(await this.canEdit(actor, existing))) {
      throw new ForbiddenException("只能修改自己创建的预约");
    }
    if (existing.status !== OPEN_STATUS && existing.status !== "missed") {
      throw new BadRequestException("已完成的预约不能再修改");
    }

    const duration = this.normalizeDuration(dto.durationMinutes);
    const visitDate = dto.visitDate ?? existing.visitDate;
    const patientId = dto.patientId ?? existing.patientId;
    if (dto.patientId && dto.patientId !== existing.patientId) {
      const patient = await this.prisma.patient.findUnique({
        where: { id: dto.patientId },
        select: { id: true },
      });
      if (!patient) throw new NotFoundException("患者不存在");
    }
    const isPending = dto.isPending ?? existing.isPending;
    const doctor = dto.doctor ?? existing.doctor;
    let startTime = dto.startTime ?? existing.startTime;
    let endTime: string;

    if (!isPending) {
      if (!doctor) throw new BadRequestException("请选择预约医生");
      if (!startTime) throw new BadRequestException("请选择预约开始时间");
      endTime =
        dto.endTime ??
        (dto.startTime || dto.durationMinutes
          ? this.endTimeFor(startTime, duration)
          : existing.endTime);
      if (!endTime || endTime <= startTime) {
        throw new BadRequestException("结束时间必须晚于开始时间");
      }
      this.assertSlotValid(startTime, endTime);
      await this.assertTimeFree({
        patientId,
        visitDate,
        startTime,
        endTime,
        doctor,
        excludeId: id,
      });
    } else {
      startTime = "";
      endTime = "";
    }

    // 预约与未完成就诊同事务写入，避免预约已改、就诊未同步；
    // 有 visitId 就回写开放中的就诊医生和日期时间；
    // 已完成/已取消的就诊是历史事实，不回写。
    await this.prisma.$transaction(async (tx) => {
      await assertNoOccupyingAppointment(tx, patientId, visitDate, id);
      if (existing.visitId != null && visitDate !== existing.visitDate) {
        await assertNoSameDayVisit(tx, patientId, visitDate, existing.visitId);
      }
      await tx.appointment.update({
        where: { id },
        data: {
          status:
            existing.status === "missed" && !isPending
              ? OPEN_STATUS
              : existing.status,
          missedReason: "",
          patientId,
          visitDate,
          startTime,
          endTime,
          doctor,
          kind: dto.kind ?? existing.kind,
          items: dto.items ?? existing.items,
          remark: dto.remark ?? existing.remark,
          isPending,
          pendingReason: isPending
            ? (dto.pendingReason ?? existing.pendingReason ?? "patient_time")
            : "",
          source: dto.source ?? existing.source,
        },
      });
      if (existing.visitId != null) {
        await tx.patientVisit.updateMany({
          where: { id: existing.visitId, status: { in: OPEN_VISIT_STATUSES } },
          data: { doctor, visitDate, startTime, endTime },
        });
      }
    });
    return { ok: true };
  }

  async miss(id: number, reason: string, actor: Actor) {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id },
    });
    if (!appointment) throw new NotFoundException("预约不存在");
    if (!(await this.canEdit(actor, appointment))) {
      throw new ForbiddenException("只能操作自己创建的预约");
    }
    if (appointment.status !== OPEN_STATUS) {
      throw new BadRequestException("只有预约中的记录可以标记失约");
    }
    if (appointment.visitId) {
      throw new BadRequestException("已开始接诊的预约不能标记失约");
    }
    await this.prisma.appointment.update({
      where: { id },
      data: { status: "missed", missedReason: reason.trim() },
    });
    return { ok: true };
  }

  /** 开始接诊：把预约落成一条 Visit（就诊记录） */
  async start(id: number) {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id },
    });
    if (!appointment) throw new NotFoundException("预约不存在");
    if (appointment.status !== OPEN_STATUS) {
      throw new BadRequestException("只有预约中的记录可以开始接诊");
    }
    if (appointment.visitId) return { visitId: appointment.visitId };
    const visitId = await this.prisma.$transaction(async (tx) => {
      const existing = await findSameDayVisit(
        tx,
        appointment.patientId,
        appointment.visitDate,
      );
      if (existing) {
        const linked = await tx.appointment.findUnique({
          where: { visitId: existing.id },
          select: { id: true },
        });
        if (linked && linked.id !== id) {
          throw new BadRequestException("该患者当天已有预约");
        }
        await tx.appointment.update({
          where: { id },
          data: { visitId: existing.id },
        });
        return existing.id;
      }
      const visit = await tx.patientVisit.create({
        data: {
          patientId: appointment.patientId,
          visitDate: appointment.visitDate,
          startTime: appointment.startTime,
          endTime: appointment.endTime,
          kind: appointment.kind,
          status: "booked",
          doctor: appointment.doctor,
          remark: appointment.remark,
          items: appointment.items,
          source: "manual",
          createdById: appointment.createdById,
        },
      });
      await tx.appointment.update({
        where: { id },
        data: { visitId: visit.id },
      });
      return visit.id;
    });
    return { visitId };
  }

  async remove(id: number, opts?: { allowPast?: boolean }) {
    const appointment = await this.prisma.appointment.findUnique({
      where: { id },
    });
    if (!appointment) throw new NotFoundException("预约不存在");
    if (appointment.visitId) {
      throw new BadRequestException("已生成就诊记录的预约不能删除");
    }
    const today = dayjs().format("YYYY-MM-DD");
    if (
      !appointment.isPending &&
      appointment.visitDate < today &&
      !opts?.allowPast
    ) {
      throw new BadRequestException("过去的预约不能删除，请标记为失约");
    }
    await this.prisma.appointment.delete({ where: { id } });
    return { ok: true };
  }
}
