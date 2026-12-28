import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { MedicalRecord, Prisma } from "@prisma/client";

import { PrismaService } from "../../prisma/prisma.service";
import { fromMinutes, toMinutes } from "../appointments/appointment-options";
import { labCaseTeethMatch } from "../lab-cases/lab-case-teeth";
import {
  OPEN_VISIT_STATUSES,
  RECORD_VISIT_REMARK,
  visitKindForRecordType,
} from "../visits/visit-options";
import { SaveMedicalRecordDto } from "./dto/save-medical-record.dto";
import {
  hasTreatment,
  isTreatmentRequired,
  isOrthoRecordType,
  isReturnRecordType,
  isTeethSubsetOfGroup,
  MEDICAL_RECORD_FIELDS,
  type MedicalRecordType,
  normalizeIds,
  normalizePlanItems,
  normalizeToothEntries,
  normalizeTreatmentEntries,
  pickRecordContent,
  planGroupLabel,
  type PlanItemInput,
  planItemDoneDate,
  returnTypeForFirst,
} from "./record-rules";
import { normalizeRecordImageIds } from "./record-images";

const RECORD_INCLUDE = {
  images: {
    orderBy: { sort: "asc" as const },
    include: { image: true },
  },
  planItems: {
    orderBy: { sort: "asc" },
    include: {
      visits: { select: { recordId: true } },
      lines: {
        orderBy: { sort: "asc" },
        include: {
          completions: {
            select: {
              recordId: true,
              record: { select: { visitDate: true } },
            },
          },
        },
      },
    },
  },
  planItemVisits: {
    select: { planItemId: true },
    orderBy: { planItemId: "asc" },
  },
  planLineCompletions: {
    select: { planLineId: true },
    orderBy: { planLineId: "asc" },
  },
} satisfies Prisma.MedicalRecordInclude;

type RecordWithPlan = Prisma.MedicalRecordGetPayload<{
  include: typeof RECORD_INCLUDE;
}>;

function mapRecord(r: RecordWithPlan) {
  return {
    id: r.id,
    patientId: r.patientId,
    visitId: r.visitId,
    type: r.type,
    visitDate: r.visitDate,
    visitTime: r.visitTime,
    doctor: r.doctor,
    nurse: r.nurse,
    chiefComplaint: r.chiefComplaint,
    presentIllness: r.presentIllness,
    pastHistory: r.pastHistory,
    oralExam: normalizeToothEntries(r.oralExam),
    auxiliaryExam: r.auxiliaryExam,
    diagnosis: normalizeToothEntries(r.diagnosis),
    treatmentPlan: r.planItems.map((i) => {
      const lines = i.lines.map((line) => ({
        id: line.id,
        feeItemId: line.feeItemId,
        name: line.name,
        teeth: line.teeth,
        unitPrice: line.unitPrice,
        quantity: line.quantity,
        discountPercent: line.discountPercent,
        remark: line.remark,
        // 初诊自己的处置关联不算复诊次数
        followUpCount: i.visits.filter((visit) => visit.recordId !== i.recordId)
          .length,
        doneDate: planItemDoneDate(
          line.completions.map((completion) => ({
            visitDate: completion.record.visitDate,
            completes: true,
          })),
        ),
      }));
      const returnIds = new Set(
        i.visits
          .filter((visit) => visit.recordId !== i.recordId)
          .map((visit) => visit.recordId),
      );
      const doneDates = lines
        .map((line) => line.doneDate)
        .filter((d): d is string => d != null)
        .sort();
      return {
        id: i.id,
        teeth: i.teeth,
        text: planGroupLabel(i.lines),
        lines,
        followUpCount: returnIds.size,
        doneDate:
          lines.length > 0 && doneDates.length === lines.length
            ? doneDates[doneDates.length - 1]
            : null,
      };
    }),
    treatment: normalizeTreatmentEntries(r.treatment),
    advice: r.advice,
    remark: r.remark,
    images: r.images.map((link) => ({
      id: link.image.id,
      patientId: link.image.patientId,
      visitId: link.image.visitId,
      category: link.image.category,
      subcategory: link.image.subcategory,
      takenDate: link.image.takenDate,
      takenTime: link.image.takenTime,
      originalName: link.image.originalName,
      mimeType: link.image.mimeType,
      size: link.image.size,
      remark: link.image.remark,
      createdAt: link.image.createdAt.toISOString(),
    })),
    planItemIds: r.planItemVisits.map((visit) => visit.planItemId),
    completedPlanLineIds: r.planLineCompletions.map(
      (completion) => completion.planLineId,
    ),
    updatedAt: r.updatedAt.toISOString(),
  };
}

@Injectable()
export class MedicalRecordsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(patientId: number) {
    const rows = await this.prisma.medicalRecord.findMany({
      where: { patientId },
      include: RECORD_INCLUDE,
      orderBy: [{ visitDate: "desc" }, { visitTime: "desc" }, { id: "desc" }],
    });
    return rows.map(mapRecord);
  }

  private async resolveVisitId(
    tx: Prisma.TransactionClient,
    dto: SaveMedicalRecordDto,
    doctor: string,
  ): Promise<number> {
    if (dto.createVisit) {
      // 同一天已有「已预约 / 已到店、还没写病历」的就诊就复用它，避免正畸点过「就诊」后又多出一条
      const openVisit = await tx.patientVisit.findFirst({
        where: {
          patientId: dto.patientId,
          visitDate: dto.visitDate,
          status: { in: OPEN_VISIT_STATUSES },
          medicalRecords: { none: {} },
        },
        orderBy: { id: "desc" },
      });
      if (openVisit) return openVisit.id;
      const visit = await tx.patientVisit.create({
        data: {
          patientId: dto.patientId,
          visitDate: dto.visitDate,
          startTime: dto.visitTime ?? "",
          endTime: dto.visitTime
            ? fromMinutes(toMinutes(dto.visitTime) + 30)
            : "",
          kind: visitKindForRecordType(dto.type),
          status: "completed",
          doctor,
          completedAt: new Date(),
          remark: RECORD_VISIT_REMARK,
        },
      });
      await tx.appointment.create({
        data: {
          patientId: dto.patientId,
          visitId: visit.id,
          visitDate: visit.visitDate,
          startTime: visit.startTime,
          endTime: visit.endTime,
          kind: visit.kind,
          status: "completed",
          doctor,
          remark: visit.remark,
          source: "walk_in",
          completedAt: new Date(),
        },
      });
      return visit.id;
    }
    if (dto.visitId == null) {
      throw new BadRequestException(
        "病历必须关联就诊：请新建或选择一条就诊记录",
      );
    }
    const visit = await tx.patientVisit.findUnique({
      where: { id: dto.visitId },
    });
    if (!visit || visit.patientId !== dto.patientId) {
      throw new BadRequestException("关联的就诊不存在");
    }
    return visit.id;
  }

  /** 写了病历即治疗完成；病历填了医生时就诊医生以病历为准；返回就诊的日期时间 */
  private async syncVisit(
    tx: Prisma.TransactionClient,
    visitId: number,
    doctor: string,
    visitTime = "",
  ) {
    const visit = await tx.patientVisit.findUniqueOrThrow({
      where: { id: visitId },
      select: { visitDate: true, startTime: true, endTime: true },
    });
    const startTime = visit.startTime || visitTime;
    const endTime =
      visit.endTime ||
      (startTime ? fromMinutes(toMinutes(startTime) + 30) : "");
    await tx.patientVisit.updateMany({
      where: { id: visitId, status: { in: OPEN_VISIT_STATUSES } },
      data: { status: "completed", completedAt: new Date() },
    });
    const visitData: {
      doctor?: string;
      startTime?: string;
      endTime?: string;
    } = {};
    if (doctor) visitData.doctor = doctor;
    if (startTime) {
      visitData.startTime = startTime;
      visitData.endTime = endTime;
    }
    if (Object.keys(visitData).length) {
      await tx.patientVisit.update({
        where: { id: visitId },
        data: visitData,
      });
    }
    await tx.appointment.updateMany({
      where: { visitId },
      data: {
        status: "completed",
        completedAt: new Date(),
        ...(doctor ? { doctor } : {}),
        ...(startTime ? { startTime, endTime } : {}),
      },
    });
    return { visitDate: visit.visitDate, visitTime: startTime };
  }
  /** 编辑病历改了日期时间时，同步到所在就诊、预约和同就诊的其他病历 */
  private async rescheduleVisit(
    tx: Prisma.TransactionClient,
    visitId: number,
    visitDate: string,
    nextTime: string | undefined,
  ) {
    const visit = await tx.patientVisit.findUniqueOrThrow({
      where: { id: visitId },
      select: { visitDate: true, startTime: true, endTime: true },
    });
    const visitTime = nextTime ?? visit.startTime;
    if (visit.visitDate === visitDate && visit.startTime === visitTime) return;
    const duration =
      visit.startTime && visit.endTime
        ? toMinutes(visit.endTime) - toMinutes(visit.startTime)
        : 30;
    const endTime = visitTime
      ? fromMinutes(toMinutes(visitTime) + (duration > 0 ? duration : 30))
      : "";
    const data = { visitDate, startTime: visitTime, endTime };
    await tx.patientVisit.update({ where: { id: visitId }, data });
    await tx.appointment.updateMany({ where: { visitId }, data });
    await tx.medicalRecord.updateMany({
      where: { visitId },
      data: { visitDate, visitTime },
    });
    await tx.chargeOrder.updateMany({
      where: { isCourse: true, record: { visitId } },
      data: { chargeDate: visitDate },
    });
    await tx.labCase.updateMany({
      where: { impressRecord: { visitId }, status: { not: "cancelled" } },
      data: { impressedAt: visitDate },
    });
    await tx.labCase.updateMany({
      where: { seatedRecord: { visitId }, status: "seated" },
      data: { seatedAt: visitDate },
    });
  }

  /** 病历换走后，原就诊没有其他病历时：由病历建的空就诊删掉，其余恢复为待写病历 */
  private async releaseVisit(tx: Prisma.TransactionClient, visitId: number) {
    const visit = await tx.patientVisit.findUnique({
      where: { id: visitId },
      select: {
        status: true,
        remark: true,
        _count: {
          select: {
            medicalRecords: true,
            chargeOrders: true,
            chargePayments: true,
            images: true,
          },
        },
      },
    });
    if (!visit || visit._count.medicalRecords > 0) return;
    if (
      visit.remark === RECORD_VISIT_REMARK &&
      visit._count.chargeOrders === 0 &&
      visit._count.chargePayments === 0 &&
      visit._count.images === 0 &&
      (await tx.labCase.count({
        where: { impressVisitId: visitId, status: { not: "cancelled" } },
      })) === 0
    ) {
      await tx.appointment.deleteMany({ where: { visitId } });
      await tx.patientVisit.delete({ where: { id: visitId } });
      return;
    }
    if (visit.status !== "completed") return;
    const data = { status: "booked", completedAt: null };
    await tx.patientVisit.update({ where: { id: visitId }, data });
    await tx.appointment.updateMany({ where: { visitId }, data });
  }

  /** 正畸类病历把未结束正畸档案的上次就诊推到病历日期；只往后推 */
  private async syncOrthodontics(
    tx: Prisma.TransactionClient,
    patientId: number,
    type: MedicalRecordType,
    visitDate: string,
  ) {
    if (!isOrthoRecordType(type)) return;
    await tx.orthodonticsPatient.updateMany({
      where: {
        patientId,
        category: { not: "completed" },
        OR: [{ lastVisitDate: null }, { lastVisitDate: { lt: visitDate } }],
      },
      data: { lastVisitDate: visitDate },
    });
  }

  /** 复诊归属同一份初诊的治疗计划组；允许独立复诊，不强制关联 */
  private async resolvePlanItemIds(
    tx: Prisma.TransactionClient,
    dto: SaveMedicalRecordDto,
    existing: MedicalRecord | null,
  ): Promise<{ ids: number[]; parentType: string | null }> {
    if (!isReturnRecordType(dto.type)) return { ids: [], parentType: null };
    const existingIds = existing
      ? (
          await tx.planItemVisit.findMany({
            where: { recordId: existing.id },
            select: { planItemId: true },
          })
        ).map((visit) => visit.planItemId)
      : [];
    const ids = normalizeIds(
      dto.planItemIds !== undefined ? dto.planItemIds : existingIds,
    );
    if (!ids.length) return { ids: [], parentType: null };
    const items = await tx.treatmentPlanItem.findMany({
      where: { id: { in: ids } },
      include: { record: { select: { patientId: true, type: true } } },
    });
    if (
      items.length !== ids.length ||
      items.some(
        (item) =>
          item.record.patientId !== dto.patientId ||
          !["first", "orthoFirst"].includes(item.record.type),
      )
    ) {
      throw new BadRequestException("关联的治疗计划不存在");
    }
    if (new Set(items.map((item) => item.recordId)).size > 1) {
      throw new BadRequestException("只能关联同一份初诊的治疗计划");
    }
    return { ids, parentType: items[0].record.type };
  }

  /** 解析本次标记完成的计划明细；初诊新建行按提交下标映射，复诊仅允许本复诊归属计划组下的明细 */
  private async resolveLineCompletionIds(
    tx: Prisma.TransactionClient,
    dto: SaveMedicalRecordDto,
    recordId: number | null,
    existing: MedicalRecord | null,
    planItemIds: number[],
  ): Promise<number[]> {
    if (dto.completedPlanLines === undefined && existing) {
      const rows = await tx.planLineCompletion.findMany({
        where: { recordId: existing.id },
        select: { planLineId: true },
      });
      return rows.map((row) => row.planLineId);
    }
    const entries = dto.completedPlanLines ?? [];
    if (!entries.length) return [];
    if (dto.type === "first" || dto.type === "orthoFirst") {
      if (recordId == null) return [];
      const items = await tx.treatmentPlanItem.findMany({
        where: { recordId },
        orderBy: { sort: "asc" },
        include: {
          lines: { orderBy: { sort: "asc" }, select: { id: true } },
        },
      });
      const lines = items.flatMap((item) => item.lines);
      const out: number[] = [];
      for (const entry of entries) {
        // 明细行被删或顺序变化时忽略这条完成标记，避免整份病历保存失败
        const index =
          entry.planLineId != null
            ? lines.findIndex((line) => line.id === entry.planLineId)
            : (entry.planLineIndex ?? -1);
        if (index < 0 || index >= lines.length) continue;
        out.push(lines[index].id);
      }
      return normalizeIds(out);
    }
    if (!isReturnRecordType(dto.type)) return [];
    const lineIds = normalizeIds(
      entries
        .map((entry) => entry.planLineId)
        .filter((id): id is number => id != null),
    );
    if (!lineIds.length) return [];
    const lines = await tx.treatmentPlanLine.findMany({
      where: { id: { in: lineIds } },
      select: { id: true, planItemId: true },
    });
    if (
      lines.length !== lineIds.length ||
      lines.some((line) => !planItemIds.includes(line.planItemId))
    ) {
      throw new BadRequestException("完成标记的治疗计划明细不存在");
    }
    return lineIds;
  }

  private async writePlanItemVisits(
    tx: Prisma.TransactionClient,
    recordId: number,
    planItemIds: number[],
  ) {
    await tx.planItemVisit.deleteMany({ where: { recordId } });
    if (planItemIds.length) {
      await tx.planItemVisit.createMany({
        data: planItemIds.map((planItemId) => ({ recordId, planItemId })),
      });
    }
  }

  private async writePlanLineCompletions(
    tx: Prisma.TransactionClient,
    recordId: number,
    planLineIds: number[],
  ) {
    await tx.planLineCompletion.deleteMany({ where: { recordId } });
    if (planLineIds.length) {
      await tx.planLineCompletion.createMany({
        data: planLineIds.map((planLineId) => ({ recordId, planLineId })),
      });
    }
  }

  private async syncRecordImages(
    tx: Prisma.TransactionClient,
    recordId: number,
    patientId: number,
    rawIds: number[] | undefined,
  ) {
    if (rawIds === undefined) return;
    const imageIds = normalizeRecordImageIds(rawIds);
    if (imageIds.length) {
      const rows = await tx.patientImage.findMany({
        where: { id: { in: imageIds }, patientId },
        select: { id: true },
      });
      if (rows.length !== imageIds.length) {
        throw new BadRequestException("相关影像不属于该患者");
      }
    }
    await tx.medicalRecordImage.deleteMany({ where: { recordId } });
    if (imageIds.length) {
      await tx.medicalRecordImage.createMany({
        data: imageIds.map((imageId, sort) => ({ recordId, imageId, sort })),
      });
    }
  }

  private toData(dto: SaveMedicalRecordDto) {
    const content = pickRecordContent(dto.type, dto);
    if (isTreatmentRequired(dto.type) && !hasTreatment(content.treatment)) {
      throw new BadRequestException("请填写处置");
    }
    const planItems: PlanItemInput[] = MEDICAL_RECORD_FIELDS[dto.type].includes(
      "treatmentPlan",
    )
      ? normalizePlanItems(dto.treatmentPlan)
      : [];
    if (planItems.length > 1) {
      throw new BadRequestException("治疗计划只允许一个牙位组");
    }
    for (const item of planItems) {
      if (!item.lines.length) {
        throw new BadRequestException("请选择治疗计划项目");
      }
      const outside = item.lines.find(
        (line) => !isTeethSubsetOfGroup(line.teeth, item.teeth),
      );
      if (outside) {
        throw new BadRequestException(
          `治疗计划「${outside.name}」的牙位不在整组牙位内`,
        );
      }
    }
    return {
      data: {
        type: dto.type,
        visitDate: dto.visitDate,
        visitTime: dto.visitTime ?? "",
        doctor: dto.doctor?.trim() ?? "",
        nurse: dto.nurse?.trim() ?? "",
        ...content,
      },
      planItems,
    };
  }

  private async syncPlanLines(
    tx: Prisma.TransactionClient,
    planItemId: number,
    lines: PlanItemInput["lines"],
  ) {
    const existing = await tx.treatmentPlanLine.findMany({
      where: { planItemId },
      select: { id: true },
    });
    const existingIds = new Set(existing.map((e) => e.id));
    const keepIds = lines
      .map((l) => l.id)
      .filter((id): id is number => id != null && existingIds.has(id));
    await tx.treatmentPlanLine.deleteMany({
      where: { planItemId, id: { notIn: keepIds } },
    });
    for (const [sort, line] of lines.entries()) {
      const data = {
        sort,
        feeItemId: line.feeItemId,
        name: line.name,
        teeth: line.teeth,
        unitPrice: line.unitPrice,
        quantity: line.quantity,
        discountPercent: line.discountPercent,
        remark: line.remark,
      };
      if (line.id != null && existingIds.has(line.id)) {
        await tx.treatmentPlanLine.update({ where: { id: line.id }, data });
      } else {
        await tx.treatmentPlanLine.create({
          data: { planItemId, ...data },
        });
      }
    }
  }

  /** 已有组按 id 更新，新组新建；明细同步；删掉的组其复诊关联一并删除 */
  private async syncPlanItems(
    tx: Prisma.TransactionClient,
    recordId: number,
    items: PlanItemInput[],
  ) {
    const existing = await tx.treatmentPlanItem.findMany({
      where: { recordId },
      select: { id: true },
    });
    const existingIds = new Set(existing.map((e) => e.id));
    const keepIds = items
      .map((i) => i.id)
      .filter((id): id is number => id != null && existingIds.has(id));
    await tx.treatmentPlanItem.deleteMany({
      where: { recordId, id: { notIn: keepIds } },
    });
    for (const [sort, item] of items.entries()) {
      const data = { sort, teeth: item.teeth };
      let planItemId: number;
      if (item.id != null && existingIds.has(item.id)) {
        await tx.treatmentPlanItem.update({ where: { id: item.id }, data });
        planItemId = item.id;
      } else {
        const created = await tx.treatmentPlanItem.create({
          data: { recordId, ...data },
        });
        planItemId = created.id;
      }
      await this.syncPlanLines(tx, planItemId, item.lines);
    }
  }

  /** 按处置行绑定的加工件同步取模和戴入，并把新建加工件的 id 写回处置行 */
  private async applyLabCaseHooks(
    tx: Prisma.TransactionClient,
    record: MedicalRecord,
  ) {
    const treatment = normalizeTreatmentEntries(record.treatment);
    const impressCases = await tx.labCase.findMany({
      where: { impressRecordId: record.id, status: { not: "cancelled" } },
    });
    const keptImpress = new Set<number>();
    for (const entry of treatment) {
      if (!entry.labImpress) continue;
      const data = {
        impressVisitId: record.visitId,
        teeth: entry.teeth,
        impressedAt: record.visitDate,
        doctor: record.doctor,
      };
      const existing = impressCases.find(
        (row) => row.id === entry.labImpressId && !keptImpress.has(row.id),
      );
      if (existing) {
        if (
          existing.status !== "pending_send" &&
          !labCaseTeethMatch(existing.teeth, entry.teeth)
        ) {
          throw new BadRequestException("该加工件已送工，不能修改取模的牙位");
        }
        await tx.labCase.update({ where: { id: existing.id }, data });
        keptImpress.add(existing.id);
        continue;
      }
      const created = await tx.labCase.create({
        data: {
          ...data,
          patientId: record.patientId,
          impressRecordId: record.id,
          status: "pending_send",
        },
      });
      entry.labImpressId = created.id;
      keptImpress.add(created.id);
    }
    for (const row of impressCases) {
      if (keptImpress.has(row.id)) continue;
      if (row.status !== "pending_send") {
        throw new BadRequestException("该加工件已送工，不能取消本次取模");
      }
      await tx.labCase.update({
        where: { id: row.id },
        data: { status: "cancelled" },
      });
    }

    const seatIds = new Set<number>();
    for (const entry of treatment) {
      if (!entry.labSeated) continue;
      if (entry.labSeatId == null) {
        throw new BadRequestException("请选择要戴入的加工件");
      }
      if (seatIds.has(entry.labSeatId)) {
        throw new BadRequestException("同一个加工件只能戴入一次");
      }
      seatIds.add(entry.labSeatId);
    }
    await tx.labCase.updateMany({
      where: {
        seatedRecordId: record.id,
        status: "seated",
        id: { notIn: [...seatIds] },
      },
      data: { status: "pending_seat", seatedAt: null, seatedRecordId: null },
    });
    for (const id of seatIds) {
      const seated = await tx.labCase.updateMany({
        where: {
          id,
          patientId: record.patientId,
          OR: [
            { status: "pending_seat" },
            { status: "seated", seatedRecordId: record.id },
          ],
        },
        data: {
          status: "seated",
          seatedAt: record.visitDate,
          seatedRecordId: record.id,
        },
      });
      if (!seated.count) {
        throw new BadRequestException("所选加工件不在待戴入状态");
      }
    }

    await tx.medicalRecord.update({
      where: { id: record.id },
      data: { treatment },
    });
  }

  async create(dto: SaveMedicalRecordDto) {
    const patient = await this.prisma.patient.findUnique({
      where: { id: dto.patientId },
    });
    if (!patient) throw new NotFoundException("患者不存在");
    const record = await this.prisma.$transaction(async (tx) => {
      const { ids: planItemIds, parentType } = await this.resolvePlanItemIds(
        tx,
        dto,
        null,
      );
      if (parentType) dto.type = returnTypeForFirst(parentType);
      const { data, planItems } = this.toData(dto);
      const visitId = await this.resolveVisitId(tx, dto, data.doctor);
      const when = await this.syncVisit(
        tx,
        visitId,
        data.doctor,
        data.visitTime,
      );
      await this.syncOrthodontics(tx, dto.patientId, dto.type, when.visitDate);
      const created = await tx.medicalRecord.create({
        data: { patientId: dto.patientId, visitId, ...data, ...when },
      });
      await this.syncPlanItems(tx, created.id, planItems);
      const completedLineIds = await this.resolveLineCompletionIds(
        tx,
        dto,
        created.id,
        null,
        planItemIds,
      );
      await this.writePlanItemVisits(tx, created.id, planItemIds);
      await this.writePlanLineCompletions(tx, created.id, completedLineIds);
      await this.syncRecordImages(
        tx,
        created.id,
        dto.patientId,
        dto.imageIds ?? [],
      );
      await this.applyLabCaseHooks(tx, created);
      return tx.medicalRecord.findUniqueOrThrow({
        where: { id: created.id },
        include: RECORD_INCLUDE,
      });
    });
    return mapRecord(record);
  }

  async update(id: number, dto: SaveMedicalRecordDto) {
    const existing = await this.prisma.medicalRecord.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException("病历不存在");
    if (existing.patientId !== dto.patientId) {
      throw new BadRequestException("病历不属于该患者");
    }
    const record = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.medicalRecord.updateMany({
        where: {
          id,
          updatedAt: dto.updatedAt
            ? new Date(dto.updatedAt)
            : existing.updatedAt,
        },
        data: { updatedAt: new Date() },
      });
      if (!claimed.count) {
        throw new ConflictException(
          "这份病历已被其他人修改，请重新打开后再编辑",
        );
      }
      const { ids: planItemIds, parentType } = await this.resolvePlanItemIds(
        tx,
        dto,
        existing,
      );
      if (parentType) dto.type = returnTypeForFirst(parentType);
      const { data, planItems } = this.toData(dto);
      const visitId = await this.resolveVisitId(tx, dto, data.doctor);
      if (visitId === existing.visitId) {
        await this.rescheduleVisit(tx, visitId, data.visitDate, dto.visitTime);
      }
      const when = await this.syncVisit(
        tx,
        visitId,
        data.doctor,
        data.visitTime,
      );
      await this.syncOrthodontics(tx, dto.patientId, dto.type, when.visitDate);
      const updated = await tx.medicalRecord.update({
        where: { id },
        data: { visitId, ...data, ...when },
      });
      await tx.chargeOrder.updateMany({
        where: { recordId: id, isCourse: true },
        data: { visitId, chargeDate: when.visitDate },
      });
      await this.syncPlanItems(tx, id, planItems);
      const completedLineIds = await this.resolveLineCompletionIds(
        tx,
        dto,
        id,
        existing,
        planItemIds,
      );
      await this.writePlanItemVisits(tx, id, planItemIds);
      await this.writePlanLineCompletions(tx, id, completedLineIds);
      await this.syncRecordImages(tx, id, dto.patientId, dto.imageIds);
      await this.applyLabCaseHooks(tx, updated);
      if (existing.visitId != null && existing.visitId !== visitId) {
        await this.releaseVisit(tx, existing.visitId);
      }
      return tx.medicalRecord.findUniqueOrThrow({
        where: { id },
        include: RECORD_INCLUDE,
      });
    });
    return mapRecord(record);
  }

  async remove(id: number) {
    const existing = await this.prisma.medicalRecord.findUnique({
      where: { id },
    });
    if (!existing) throw new NotFoundException("病历不存在");
    if (
      (await this.prisma.chargeOrder.count({ where: { recordId: id } })) > 0
    ) {
      throw new BadRequestException(
        "该就诊已关联收费，请先处理相关收费后再删除病历",
      );
    }
    if (existing.visitId != null) {
      const visit = await this.prisma.patientVisit.findUnique({
        where: { id: existing.visitId },
        select: {
          chargeOrders: { select: { id: true }, take: 1 },
          chargePayments: { select: { id: true }, take: 1 },
        },
      });
      if (
        visit &&
        (visit.chargeOrders.length > 0 || visit.chargePayments.length > 0)
      ) {
        throw new BadRequestException(
          "该就诊已关联收费，请先处理相关收费后再删除病历",
        );
      }
    }
    await this.prisma.$transaction(async (tx) => {
      const sentLabCases = await tx.labCase.count({
        where: {
          impressRecordId: id,
          status: { notIn: ["pending_send", "cancelled"] },
        },
      });
      if (sentLabCases > 0) {
        throw new BadRequestException("该病历的加工件已送工，不能删除这份病历");
      }
      await tx.labCase.updateMany({
        where: { impressRecordId: id, status: "pending_send" },
        data: { status: "cancelled", impressVisitId: null },
      });
      await tx.labCase.updateMany({
        where: { seatedRecordId: id, status: "seated" },
        data: { status: "pending_seat", seatedAt: null, seatedRecordId: null },
      });
      await tx.medicalRecord.delete({ where: { id } });
      if (existing.visitId == null) return;
      // 病历删去后，若该就诊已无其他病历和收费单，关联的就诊与预约一并删除
      const visit = await tx.patientVisit.findFirst({
        where: {
          id: existing.visitId,
          medicalRecords: { none: {} },
          chargeOrders: { none: {} },
        },
        select: { id: true },
      });
      if (!visit) return;
      // 就诊删除后预约会变成没有就诊记录的孤立卡，一并清掉
      await tx.appointment.deleteMany({ where: { visitId: visit.id } });
      await tx.patientVisit.delete({ where: { id: visit.id } });
    });
    return { ok: true };
  }
}
