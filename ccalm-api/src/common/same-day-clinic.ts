import { BadRequestException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";

export const SAME_DAY_RECORD_MESSAGE = "该患者当天已有病历";
export const SAME_DAY_VISIT_MESSAGE = "该患者当天已有就诊";
export const SAME_DAY_APPOINTMENT_MESSAGE = "该患者当天已有预约";

/** 失约不占当天名额，同一天可以再约 */
export const OCCUPYING_APPOINTMENT_STATUSES = ["booked", "completed"] as const;

type Db = Prisma.TransactionClient;

export async function findSameDayVisit(
  db: Db,
  patientId: number,
  visitDate: string,
  excludeId?: number,
) {
  return db.patientVisit.findFirst({
    where: {
      patientId,
      visitDate,
      ...(excludeId != null ? { id: { not: excludeId } } : {}),
    },
    orderBy: { id: "desc" },
  });
}

export async function findOccupyingAppointment(
  db: Db,
  patientId: number,
  visitDate: string,
  excludeId?: number,
) {
  return db.appointment.findFirst({
    where: {
      patientId,
      visitDate,
      status: { in: [...OCCUPYING_APPOINTMENT_STATUSES] },
      ...(excludeId != null ? { id: { not: excludeId } } : {}),
    },
    orderBy: { id: "desc" },
  });
}

export async function findSameDayRecord(
  db: Db,
  patientId: number,
  visitDate: string,
  excludeId?: number,
) {
  return db.medicalRecord.findFirst({
    where: {
      patientId,
      visitDate,
      ...(excludeId != null ? { id: { not: excludeId } } : {}),
    },
    select: { id: true },
  });
}

export async function assertNoSameDayVisit(
  db: Db,
  patientId: number,
  visitDate: string,
  excludeId?: number,
) {
  if (await findSameDayVisit(db, patientId, visitDate, excludeId)) {
    throw new BadRequestException(SAME_DAY_VISIT_MESSAGE);
  }
}

export async function assertNoOccupyingAppointment(
  db: Db,
  patientId: number,
  visitDate: string,
  excludeId?: number,
) {
  if (await findOccupyingAppointment(db, patientId, visitDate, excludeId)) {
    throw new BadRequestException(SAME_DAY_APPOINTMENT_MESSAGE);
  }
}

export async function assertNoSameDayRecord(
  db: Db,
  patientId: number,
  visitDate: string,
  excludeId?: number,
) {
  if (await findSameDayRecord(db, patientId, visitDate, excludeId)) {
    throw new BadRequestException(SAME_DAY_RECORD_MESSAGE);
  }
}

export async function ensureSameDayVisit(
  db: Db,
  params: {
    patientId: number;
    visitDate: string;
    startTime: string;
    endTime: string;
    kind: string;
    status: string;
    doctor: string;
    remark: string;
    source: string;
    arrivedAt?: Date | null;
    completedAt?: Date | null;
  },
) {
  const existing = await findSameDayVisit(
    db,
    params.patientId,
    params.visitDate,
  );
  if (existing) return existing;

  const appointment = await findOccupyingAppointment(
    db,
    params.patientId,
    params.visitDate,
  );
  if (appointment?.visitId != null) {
    const linked = await db.patientVisit.findUnique({
      where: { id: appointment.visitId },
    });
    if (linked) return linked;
  }
  if (appointment) {
    const visit = await db.patientVisit.create({
      data: {
        patientId: params.patientId,
        visitDate: appointment.visitDate,
        startTime: appointment.startTime || params.startTime,
        endTime: appointment.endTime || params.endTime,
        kind: appointment.kind || params.kind,
        status: params.status,
        doctor: params.doctor || appointment.doctor,
        remark: appointment.remark || params.remark,
        items: appointment.items,
        source: appointment.source || params.source,
        createdById: appointment.createdById,
        arrivedAt: params.arrivedAt ?? null,
        completedAt: params.completedAt ?? null,
      },
    });
    await db.appointment.update({
      where: { id: appointment.id },
      data: {
        visitId: visit.id,
        status:
          params.status === "completed" ? "completed" : appointment.status,
        completedAt: params.completedAt ?? appointment.completedAt,
      },
    });
    return visit;
  }

  const visit = await db.patientVisit.create({
    data: {
      patientId: params.patientId,
      visitDate: params.visitDate,
      startTime: params.startTime,
      endTime: params.endTime,
      kind: params.kind,
      status: params.status,
      doctor: params.doctor,
      remark: params.remark,
      source: params.source,
      arrivedAt: params.arrivedAt ?? null,
      completedAt: params.completedAt ?? null,
    },
  });
  await db.appointment.create({
    data: {
      patientId: params.patientId,
      visitId: visit.id,
      visitDate: visit.visitDate,
      startTime: visit.startTime,
      endTime: visit.endTime,
      kind: visit.kind,
      status: params.status === "completed" ? "completed" : "booked",
      doctor: visit.doctor,
      remark: visit.remark,
      source: params.source,
      completedAt: params.completedAt ?? null,
    },
  });
  return visit;
}
