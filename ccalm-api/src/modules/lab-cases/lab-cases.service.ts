import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { LabCase, Prisma } from "@prisma/client";
import dayjs from "dayjs";

import { PrismaService } from "../../prisma/prisma.service";
import { CreateLabCaseDto } from "./dto/create-lab-case.dto";
import { ReturnLabCaseDto } from "./dto/return-lab-case.dto";
import { ReworkLabCaseDto } from "./dto/rework-lab-case.dto";
import { SendLabCaseDto } from "./dto/send-lab-case.dto";
import {
  daysSinceSent,
  isLabCaseStatus,
  LAB_CASE_KIND_LABELS,
  LAB_CASE_OPEN_STATUSES,
  LAB_CASE_RETURN_PURPOSE_STATUS,
  LAB_CASE_REWORK_STATUSES,
  LAB_CASE_STATUS_LABELS,
  type LabCaseKind,
  type LabCaseStatus,
} from "./lab-case-options";
import { labCaseTeethMatch } from "./lab-case-teeth";
import { normalizeTeethFdiString } from "../medical-records/record-rules";

const LAB_CASE_INCLUDE = {
  patient: { select: { name: true, phone: true, chartNo: true } },
} satisfies Prisma.LabCaseInclude;

type LabCaseWithPatient = Prisma.LabCaseGetPayload<{
  include: typeof LAB_CASE_INCLUDE;
}>;

@Injectable()
export class LabCasesService {
  constructor(private readonly prisma: PrismaService) {}

  private today() {
    return dayjs().format("YYYY-MM-DD");
  }

  mapRow(row: LabCase | LabCaseWithPatient) {
    const patient =
      "patient" in row && row.patient
        ? row.patient
        : { name: "", phone: "", chartNo: "" };
    const status = row.status as LabCaseStatus;
    const kind = row.kind as LabCaseKind;
    return {
      id: row.id,
      patientId: row.patientId,
      name: patient.name,
      phone: patient.phone,
      chartNo: patient.chartNo,
      impressRecordId: row.impressRecordId,
      impressVisitId: row.impressVisitId,
      teeth: row.teeth,
      kind,
      kindLabel: LAB_CASE_KIND_LABELS[kind] ?? kind,
      status,
      statusLabel: LAB_CASE_STATUS_LABELS[status] ?? status,
      impressedAt: row.impressedAt,
      sentAt: row.sentAt,
      daysSinceSent: daysSinceSent(row.sentAt, this.today()),
      returnedAt: row.returnedAt,
      seatedAt: row.seatedAt,
      labName: row.labName,
      labOrderNo: row.labOrderNo,
      expectedReturnDate: row.expectedReturnDate,
      doctor: row.doctor,
      note: row.note,
    };
  }

  async list(params: {
    patientId?: number;
    status?: string;
    openOnly?: boolean;
  }) {
    const where: Prisma.LabCaseWhereInput = {};
    if (params.patientId != null) where.patientId = params.patientId;
    if (params.openOnly) {
      where.status = { in: [...LAB_CASE_OPEN_STATUSES] };
    } else if (params.status) {
      if (!isLabCaseStatus(params.status)) {
        throw new BadRequestException("状态无效");
      }
      where.status = params.status;
    }
    const rows = await this.prisma.labCase.findMany({
      where,
      include: LAB_CASE_INCLUDE,
      orderBy: [{ impressedAt: "desc" }, { id: "desc" }],
    });
    return rows.map((row) => this.mapRow(row));
  }

  async create(dto: CreateLabCaseDto) {
    const patient = await this.prisma.patient.findUnique({
      where: { id: dto.patientId },
    });
    if (!patient) throw new NotFoundException("患者不存在");
    if (dto.impressRecordId != null) {
      const record = await this.prisma.medicalRecord.findUnique({
        where: { id: dto.impressRecordId },
      });
      if (!record || record.patientId !== dto.patientId) {
        throw new BadRequestException("取模病历无效");
      }
    }
    const row = await this.prisma.labCase.create({
      data: {
        patientId: dto.patientId,
        impressRecordId: dto.impressRecordId ?? null,
        impressVisitId: dto.impressVisitId ?? null,
        teeth: dto.teeth?.trim() ?? "",
        kind: dto.kind ?? "fixed",
        status: "pending_send",
        impressedAt: dto.impressedAt,
        doctor: dto.doctor?.trim() ?? "",
        note: dto.note?.trim() ?? "",
      },
      include: LAB_CASE_INCLUDE,
    });
    return this.mapRow(row);
  }

  /** 病历保存时建档：同一病历+同牙位重复勾选不重复建 */
  async createFromImpress(params: {
    patientId: number;
    impressRecordId: number;
    impressVisitId: number | null;
    teeth: string;
    kind: LabCaseKind;
    impressedAt: string;
    doctor: string;
    tx?: Prisma.TransactionClient;
  }) {
    const db = params.tx ?? this.prisma;
    const teeth = normalizeTeethFdiString(params.teeth);
    const existing = await db.labCase.findFirst({
      where: {
        impressRecordId: params.impressRecordId,
        teeth,
        status: { not: "cancelled" },
      },
    });
    if (existing) return this.mapRow(existing);
    const row = await db.labCase.create({
      data: {
        patientId: params.patientId,
        impressRecordId: params.impressRecordId,
        impressVisitId: params.impressVisitId,
        teeth,
        kind: params.kind,
        status: "pending_send",
        impressedAt: params.impressedAt,
        doctor: params.doctor.trim(),
      },
    });
    return this.mapRow(row);
  }

  /**
   * 病历勾选已戴入：只关牙位匹配的待戴入件（工作台不提供戴入，靠病历闭环作提醒）。
   * 对不上不兜底；无牙位只匹配无牙位的件。
   */
  async seatFromRecord(params: {
    patientId: number;
    recordId: number;
    teeth?: string;
    seatedAt: string;
    tx?: Prisma.TransactionClient;
  }) {
    const db = params.tx ?? this.prisma;
    const seatingTeeth = params.teeth?.trim() ?? "";
    const pending = await db.labCase.findMany({
      where: { patientId: params.patientId, status: "pending_seat" },
    });
    const targets = pending.filter((row) =>
      labCaseTeethMatch(row.teeth, seatingTeeth),
    );
    for (const row of targets) {
      await db.labCase.update({
        where: { id: row.id },
        data: {
          status: "seated",
          seatedAt: params.seatedAt,
          seatedRecordId: params.recordId,
        },
      });
    }
    return targets.length;
  }

  async send(id: number, dto: SendLabCaseDto) {
    const existing = await this.prisma.labCase.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("加工件不存在");
    if (existing.status !== "pending_send") {
      throw new BadRequestException("仅待送工状态可以送工");
    }
    const row = await this.prisma.labCase.update({
      where: { id },
      data: {
        status: "in_lab",
        sentAt: dto.sentAt ?? this.today(),
        labName: dto.labName?.trim() ?? existing.labName,
        labOrderNo: dto.labOrderNo?.trim() ?? existing.labOrderNo,
        expectedReturnDate:
          dto.expectedReturnDate ?? existing.expectedReturnDate,
      },
      include: LAB_CASE_INCLUDE,
    });
    return this.mapRow(row);
  }

  async markReturned(id: number, dto: ReturnLabCaseDto) {
    const existing = await this.prisma.labCase.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("加工件不存在");
    if (existing.status !== "in_lab") {
      throw new BadRequestException("仅制作中状态可以回件");
    }
    const row = await this.prisma.labCase.update({
      where: { id },
      data: {
        status: LAB_CASE_RETURN_PURPOSE_STATUS[dto.purpose],
        returnedAt: dto.returnedAt ?? this.today(),
      },
      include: LAB_CASE_INCLUDE,
    });
    return this.mapRow(row);
  }

  /** 试戴/待戴入不满意 → 返工回厂，重记送工时间 */
  async rework(id: number, dto: ReworkLabCaseDto) {
    const existing = await this.prisma.labCase.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("加工件不存在");
    if (
      !(LAB_CASE_REWORK_STATUSES as readonly string[]).includes(existing.status)
    ) {
      throw new BadRequestException("当前状态不能返工");
    }
    const noteExtra = dto.note?.trim();
    const row = await this.prisma.labCase.update({
      where: { id },
      data: {
        status: "in_lab",
        sentAt: dto.sentAt ?? this.today(),
        returnedAt: null,
        note: noteExtra
          ? [existing.note.trim(), noteExtra].filter(Boolean).join("；")
          : existing.note,
      },
      include: LAB_CASE_INCLUDE,
    });
    return this.mapRow(row);
  }

  async cancel(id: number) {
    const existing = await this.prisma.labCase.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("加工件不存在");
    if (existing.status === "seated" || existing.status === "cancelled") {
      throw new BadRequestException("该加工件已结束，不能取消");
    }
    const row = await this.prisma.labCase.update({
      where: { id },
      data: { status: "cancelled" },
      include: LAB_CASE_INCLUDE,
    });
    return this.mapRow(row);
  }
}
