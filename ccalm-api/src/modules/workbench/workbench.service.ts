import { Injectable } from "@nestjs/common";
import dayjs from "dayjs";

import { PrismaService } from "../../prisma/prisma.service";
import { FollowUpsService } from "../follow-ups/follow-ups.service";
import { LAB_CASE_OPEN_STATUSES } from "../lab-cases/lab-case-options";
import { LabCasesService } from "../lab-cases/lab-cases.service";
import {
  planCourseStatus,
  planGroupLabel,
  planItemDoneDate,
  planLineProgress,
  unionPlanLineTeeth,
} from "../medical-records/record-rules";
import {
  daysSinceVisit,
  isOrthodonticsFollowUpDue,
} from "../orthodontics/follow-up";
import {
  courseLastVisitDate,
  todayVisitRow,
  type TodayVisitRow,
} from "./workbench.rows";

@Injectable()
export class WorkbenchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly followUps: FollowUpsService,
    private readonly labCases: LabCasesService,
  ) {}

  async overview() {
    const today = dayjs().format("YYYY-MM-DD");

    const [
      visits,
      pendingVisits,
      orthodonticsOpen,
      openCourses,
      followUpTasks,
      openLabCases,
    ] = await Promise.all([
      this.prisma.appointment.findMany({
        where: { visitDate: today, isPending: false },
        include: {
          patient: true,
          visit: {
            include: {
              medicalRecords: {
                orderBy: { id: "desc" },
                select: { type: true, doctor: true },
              },
            },
          },
        },
        orderBy: [{ startTime: "asc" }, { id: "asc" }],
      }),
      // 待写病历：所有已开始接诊（有就诊记录和预约）但还没写病历的就诊，不限日期
      this.prisma.patientVisit.findMany({
        where: {
          status: "booked",
          medicalRecords: { none: {} },
          appointment: { isNot: null },
        },
        include: { patient: true },
        orderBy: [{ visitDate: "desc" }, { startTime: "desc" }, { id: "desc" }],
      }),
      this.prisma.orthodonticsPatient.findMany({
        where: {
          category: { not: "completed" },
          lastVisitDate: { not: null },
        },
        include: { patient: true },
      }),
      this.prisma.medicalRecord.findMany({
        where: {
          type: { in: ["first", "orthoFirst"] },
          planItems: {
            some: {
              OR: [
                { lines: { none: {} } },
                {
                  lines: {
                    some: { completions: { none: {} } },
                  },
                },
              ],
            },
          },
        },
        include: {
          patient: true,
          planItems: {
            orderBy: { sort: "asc" },
            include: {
              lines: {
                orderBy: { sort: "asc" },
                select: {
                  name: true,
                  teeth: true,
                  completions: {
                    select: {
                      record: { select: { visitDate: true } },
                    },
                  },
                },
              },
            },
          },
        },
      }),
      this.followUps.list({ due: true }),
      this.labCases.list({ openOnly: true }),
    ]);

    // 工作台只看就诊数据：种植行也来自就诊（牙位快照存在预约的 implantTeeth 上）
    const todayVisits: TodayVisitRow[] = visits.map((v) =>
      todayVisitRow(v, v.implantTeeth),
    );

    const pendingRecordVisits = pendingVisits.map((v) => ({
      id: v.id,
      patientId: v.patientId,
      name: v.patient.name,
      phone: v.patient.phone,
      chartNo: v.patient.chartNo,
      visitDate: v.visitDate,
      startTime: v.startTime,
      kind: v.kind,
      doctor: v.doctor,
    }));

    const followUps = orthodonticsOpen
      .map((o) => ({
        id: o.id,
        patientId: o.patientId,
        name: o.patient.name,
        phone: o.patient.phone,
        chartNo: o.patient.chartNo,
        category: o.category,
        applianceModel: o.applianceModel,
        lastVisitDate: o.lastVisitDate,
        daysSinceLastVisit: daysSinceVisit(o.lastVisitDate),
        doctor: o.doctor,
      }))
      .filter((o) =>
        isOrthodonticsFollowUpDue(o.category, o.daysSinceLastVisit),
      )
      .sort(
        (a, b) => (b.daysSinceLastVisit ?? 0) - (a.daysSinceLastVisit ?? 0),
      );

    const coursePatientIds = [...new Set(openCourses.map((r) => r.patientId))];
    const latestVisitRows =
      coursePatientIds.length === 0
        ? []
        : await this.prisma.patientVisit.groupBy({
            by: ["patientId"],
            where: { patientId: { in: coursePatientIds } },
            _max: { visitDate: true },
          });
    const latestVisitByPatient = new Map(
      latestVisitRows.map((row) => [row.patientId, row._max.visitDate]),
    );

    const pendingCourses = openCourses
      .map((r) => {
        const items = r.planItems.map((i) => {
          const lines = i.lines.map((line) => ({
            name: line.name,
            teeth: line.teeth,
            doneDate: planItemDoneDate(
              line.completions.map((completion) => ({
                visitDate: completion.record.visitDate,
                completes: true,
              })),
            ),
          }));
          const doneDates = lines
            .map((line) => line.doneDate)
            .filter((d): d is string => d != null)
            .sort();
          return {
            teeth: unionPlanLineTeeth(lines) || i.teeth,
            text: planGroupLabel(i.lines),
            lines,
            doneDate:
              lines.length > 0 && doneDates.length === lines.length
                ? doneDates[doneDates.length - 1]
                : null,
          };
        });
        const progress = planLineProgress(items);
        const lastVisitDate = courseLastVisitDate(
          r.visitDate,
          latestVisitByPatient.get(r.patientId),
        );
        return { r, items, lastVisitDate, progress };
      })
      .filter(({ items }) => planCourseStatus(items) === "pending")
      .map(({ r, items, lastVisitDate, progress }) => ({
        recordId: r.id,
        patientId: r.patientId,
        name: r.patient.name,
        phone: r.patient.phone,
        chartNo: r.patient.chartNo,
        type: r.type,
        firstVisitDate: r.visitDate,
        doneCount: progress.done,
        totalCount: progress.total,
        pendingItems: items
          .filter((i) => !i.doneDate)
          .map((i) => ({ teeth: i.teeth, text: i.text })),
        lastVisitDate,
        daysSinceLastVisit: daysSinceVisit(lastVisitDate),
        doctor: r.doctor,
      }))
      .sort(
        (a, b) => (b.daysSinceLastVisit ?? 0) - (a.daysSinceLastVisit ?? 0),
      );

    const labCaseCounts = {
      pendingSend: openLabCases.filter((c) => c.status === "pending_send")
        .length,
      inLab: openLabCases.filter((c) => c.status === "in_lab").length,
      pendingTryAbutment: openLabCases.filter(
        (c) => c.status === "pending_try_abutment",
      ).length,
      pendingTryCoping: openLabCases.filter(
        (c) => c.status === "pending_try_coping",
      ).length,
      pendingSeat: openLabCases.filter((c) => c.status === "pending_seat")
        .length,
    };

    return {
      date: today,
      todayVisits,
      pendingRecordVisits,
      followUps,
      pendingCourses,
      followUpTasks,
      labCases: openLabCases,
      labCaseCounts,
      labCaseOpenStatuses: LAB_CASE_OPEN_STATUSES,
    };
  }
}
