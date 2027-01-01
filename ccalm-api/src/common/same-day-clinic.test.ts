import { BadRequestException } from "@nestjs/common";
import { describe, expect, it } from "vitest";

import {
  SAME_DAY_APPOINTMENT_MESSAGE,
  SAME_DAY_RECORD_MESSAGE,
  SAME_DAY_VISIT_MESSAGE,
  assertNoOccupyingAppointment,
  assertNoSameDayRecord,
  assertNoSameDayVisit,
  ensureSameDayVisit,
} from "./same-day-clinic";

type Visit = {
  id: number;
  patientId: number;
  visitDate: string;
  startTime: string;
  endTime: string;
  kind: string;
  status: string;
  doctor: string;
  remark: string;
  items: string[];
  source: string;
  createdById: string | null;
  arrivedAt: Date | null;
  completedAt: Date | null;
};

type Appointment = {
  id: number;
  patientId: number;
  visitId: number | null;
  visitDate: string;
  startTime: string;
  endTime: string;
  kind: string;
  status: string;
  doctor: string;
  remark: string;
  items: string[];
  source: string;
  createdById: string | null;
  completedAt: Date | null;
};

function fakeDb(seed?: {
  visits?: Visit[];
  appointments?: Appointment[];
  records?: { id: number; patientId: number; visitDate: string }[];
}) {
  const visits = [...(seed?.visits ?? [])];
  const appointments = [...(seed?.appointments ?? [])];
  const records = [...(seed?.records ?? [])];
  let nextVisitId = Math.max(0, ...visits.map((v) => v.id)) + 1;
  let nextAppointmentId = Math.max(0, ...appointments.map((a) => a.id)) + 1;

  return {
    visits,
    appointments,
    patientVisit: {
      findFirst: ({
        where,
      }: {
        where: { patientId: number; visitDate: string; id?: { not: number } };
      }) =>
        visits.find(
          (v) =>
            v.patientId === where.patientId &&
            v.visitDate === where.visitDate &&
            (where.id?.not == null || v.id !== where.id.not),
        ) ?? null,
      findUnique: ({ where }: { where: { id: number } }) =>
        visits.find((v) => v.id === where.id) ?? null,
      create: ({ data }: { data: Omit<Visit, "id"> }) => {
        const row = { ...data, id: nextVisitId++ };
        visits.push(row);
        return row;
      },
    },
    appointment: {
      findFirst: ({
        where,
      }: {
        where: {
          patientId: number;
          visitDate: string;
          status: { in: string[] };
          id?: { not: number };
        };
      }) =>
        appointments.find(
          (a) =>
            a.patientId === where.patientId &&
            a.visitDate === where.visitDate &&
            where.status.in.includes(a.status) &&
            (where.id?.not == null || a.id !== where.id.not),
        ) ?? null,
      create: ({ data }: { data: Omit<Appointment, "id"> }) => {
        const row = { ...data, id: nextAppointmentId++ };
        appointments.push(row);
        return row;
      },
      update: ({
        where,
        data,
      }: {
        where: { id: number };
        data: Partial<Appointment>;
      }) => {
        const row = appointments.find((a) => a.id === where.id);
        if (!row) throw new Error("missing appointment");
        Object.assign(row, data);
        return row;
      },
    },
    medicalRecord: {
      findFirst: ({
        where,
      }: {
        where: { patientId: number; visitDate: string; id?: { not: number } };
      }) =>
        records.find(
          (r) =>
            r.patientId === where.patientId &&
            r.visitDate === where.visitDate &&
            (where.id?.not == null || r.id !== where.id.not),
        ) ?? null,
    },
  };
}

const visitSeed = (overrides: Partial<Visit> = {}): Visit => ({
  id: 1,
  patientId: 8,
  visitDate: "2026-12-01",
  startTime: "09:00",
  endTime: "09:30",
  kind: "return",
  status: "booked",
  doctor: "甲",
  remark: "",
  items: [],
  source: "manual",
  createdById: null,
  arrivedAt: null,
  completedAt: null,
  ...overrides,
});

describe("同一天限制", () => {
  it("当天已有就诊时拒绝再建", async () => {
    const db = fakeDb({ visits: [visitSeed()] });
    await expect(
      assertNoSameDayVisit(db as never, 8, "2026-12-01"),
    ).rejects.toEqual(new BadRequestException(SAME_DAY_VISIT_MESSAGE));
  });

  it("改期时排除自己这条就诊", async () => {
    const db = fakeDb({ visits: [visitSeed()] });
    await expect(
      assertNoSameDayVisit(db as never, 8, "2026-12-01", 1),
    ).resolves.toBeUndefined();
  });

  it("失约预约不占当天名额", async () => {
    const db = fakeDb({
      appointments: [
        {
          id: 3,
          patientId: 8,
          visitId: null,
          visitDate: "2026-12-01",
          startTime: "09:00",
          endTime: "09:30",
          kind: "return",
          status: "missed",
          doctor: "甲",
          remark: "",
          items: [],
          source: "booking",
          createdById: null,
          completedAt: null,
        },
      ],
    });
    await expect(
      assertNoOccupyingAppointment(db as never, 8, "2026-12-01"),
    ).resolves.toBeUndefined();
  });

  it("当天已有预约中记录时拒绝再约", async () => {
    const db = fakeDb({
      appointments: [
        {
          id: 3,
          patientId: 8,
          visitId: null,
          visitDate: "2026-12-01",
          startTime: "09:00",
          endTime: "09:30",
          kind: "return",
          status: "booked",
          doctor: "甲",
          remark: "",
          items: [],
          source: "booking",
          createdById: null,
          completedAt: null,
        },
      ],
    });
    await expect(
      assertNoOccupyingAppointment(db as never, 8, "2026-12-01"),
    ).rejects.toEqual(new BadRequestException(SAME_DAY_APPOINTMENT_MESSAGE));
  });

  it("当天已有病历时拒绝再写", async () => {
    const db = fakeDb({
      records: [{ id: 11, patientId: 8, visitDate: "2026-12-01" }],
    });
    await expect(
      assertNoSameDayRecord(db as never, 8, "2026-12-01"),
    ).rejects.toEqual(new BadRequestException(SAME_DAY_RECORD_MESSAGE));
  });

  it("当天已有就诊时复用，不再新建", async () => {
    const db = fakeDb({ visits: [visitSeed({ id: 21 })] });
    const visit = await ensureSameDayVisit(db as never, {
      patientId: 8,
      visitDate: "2026-12-01",
      startTime: "10:00",
      endTime: "10:30",
      kind: "return",
      status: "completed",
      doctor: "乙",
      remark: "由病历创建",
      source: "walk_in",
    });
    expect(visit.id).toBe(21);
    expect(db.visits).toHaveLength(1);
  });

  it("当天只有预约时把就诊挂到这条预约上", async () => {
    const db = fakeDb({
      appointments: [
        {
          id: 5,
          patientId: 8,
          visitId: null,
          visitDate: "2026-12-01",
          startTime: "14:00",
          endTime: "14:30",
          kind: "return",
          status: "booked",
          doctor: "甲",
          remark: "",
          items: ["洁牙"],
          source: "booking",
          createdById: null,
          completedAt: null,
        },
      ],
    });
    const visit = await ensureSameDayVisit(db as never, {
      patientId: 8,
      visitDate: "2026-12-01",
      startTime: "15:00",
      endTime: "15:30",
      kind: "first",
      status: "completed",
      doctor: "乙",
      remark: "由病历创建",
      source: "walk_in",
      completedAt: new Date("2026-12-01T07:00:00.000Z"),
    });
    expect(visit.startTime).toBe("14:00");
    expect(db.appointments[0]?.visitId).toBe(visit.id);
    expect(db.visits).toHaveLength(1);
    expect(db.appointments).toHaveLength(1);
  });
});
