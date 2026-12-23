import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import dayjs from "dayjs";

import { PrismaService } from "../../prisma/prisma.service";
import {
  daysSinceVisit,
  isOrthodonticsFollowUpDue,
} from "../orthodontics/follow-up";
import { PatientImagesService } from "../patient-images/patient-images.service";
import { MergePatientsDto } from "./dto/merge-patients.dto";
import { SavePatientDto } from "./dto/save-patient.dto";
import { CreateTagDto, UpdateTagDto } from "./dto/save-tag.dto";
import {
  ATTENDED_VISIT_STATUSES,
  latestVisitDate,
  normalizeTags,
  PATIENT_GROUPS,
  type PatientGroup,
  parsePatientGroup,
  patientGroupWhere,
  sortPatientsByLastVisit,
} from "./patient-groups";
import { chartNoPrefix, nextChartNo } from "./chart-no";
import {
  normalizePatientIdentity,
  patientMatchWhere,
} from "./patient-identity";

@Injectable()
export class PatientsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly images: PatientImagesService,
  ) {}

  private normalizeBirthday(raw?: string | null): string | null {
    const s = raw?.trim();
    if (!s) return null;
    const d = dayjs(s);
    if (!d.isValid()) throw new BadRequestException("生日格式无效");
    return d.format("YYYY-MM-DD");
  }

  private toData(dto: SavePatientDto) {
    const identity = normalizePatientIdentity(dto);
    if (!identity.name) throw new BadRequestException("请填写姓名");
    const birthday = this.normalizeBirthday(dto.birthday);
    return {
      ...identity,
      gender: dto.gender?.trim() ?? "",
      birthday,
      age: this.resolveAge(birthday, dto.age),
      tags: normalizeTags(dto.tags),
      remark: dto.remark?.trim() ?? "",
    };
  }

  private resolveAge(
    birthday: string | null,
    age?: number | null,
  ): number | null {
    if (birthday) {
      const years = dayjs().diff(dayjs(birthday), "year");
      return Number.isFinite(years) && years >= 0 ? years : null;
    }
    if (age == null || !Number.isInteger(age) || age < 0) return null;
    return age;
  }

  private async allocateChartNo() {
    const prefix = chartNoPrefix();
    const rows = await this.prisma.patient.findMany({
      where: { chartNo: { startsWith: prefix } },
      select: { chartNo: true },
    });
    return nextChartNo(rows.map((r) => r.chartNo));
  }

  async list(filters: {
    q?: string;
    group?: string;
    tag?: string;
    page?: number;
    pageSize?: number;
  }) {
    const kw = filters.q?.trim();
    const tag = filters.tag?.trim();
    const pageSize = Math.min(100, Math.max(1, filters.pageSize ?? 20));
    const page = Math.max(1, filters.page ?? 1);
    const group = parsePatientGroup(filters.group);
    const duplicateNames =
      group === "duplicate" ? await this.duplicateNames() : [];
    const groupWhere = await this.groupWhere(group, duplicateNames);

    const where: Prisma.PatientWhereInput = {
      AND: [
        groupWhere,
        tag ? { tags: { has: tag } } : {},
        kw
          ? {
              OR: [
                { name: { contains: kw, mode: "insensitive" } },
                { phone: { contains: kw } },
                { chartNo: { contains: kw, mode: "insensitive" } },
              ],
            }
          : {},
      ],
    };

    const [total, orderingRows] = await Promise.all([
      this.prisma.patient.count({ where }),
      group === "duplicate"
        ? Promise.resolve(null)
        : this.prisma.patient.findMany({
            where,
            select: {
              id: true,
              createdAt: true,
              visits: {
                select: { visitDate: true },
                orderBy: { visitDate: "desc" },
                take: 1,
              },
              clinicVisits: {
                where: { status: { in: ATTENDED_VISIT_STATUSES } },
                select: { visitDate: true },
                orderBy: { visitDate: "desc" },
                take: 1,
              },
              orthodontics: { select: { lastVisitDate: true } },
            },
          }),
    ]);
    const patientListInclude = {
      visits: {
        select: { visitDate: true },
        orderBy: { visitDate: "desc" as const },
        take: 1,
      },
      clinicVisits: {
        where: { status: { in: ATTENDED_VISIT_STATUSES } },
        select: { visitDate: true },
        orderBy: { visitDate: "desc" as const },
        take: 1,
      },
      orthodontics: { select: { lastVisitDate: true } },
    } satisfies Prisma.PatientInclude;

    let rows: Prisma.PatientGetPayload<{
      include: typeof patientListInclude;
    }>[];
    if (group === "duplicate") {
      rows = await this.prisma.patient.findMany({
        where,
        include: patientListInclude,
        orderBy: [{ name: "asc" }, { id: "asc" }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      });
    } else {
      const ordered = sortPatientsByLastVisit(
        (orderingRows ?? []).map((patient) => ({
          ...patient,
          lastVisitDate: latestVisitDate([
            patient.visits[0]?.visitDate,
            patient.clinicVisits[0]?.visitDate,
            ...patient.orthodontics.map((item) => item.lastVisitDate),
          ]),
        })),
      );
      const pageIds = ordered
        .slice((page - 1) * pageSize, page * pageSize)
        .map((patient) => patient.id);
      if (!pageIds.length) {
        rows = [];
      } else {
        const unordered = await this.prisma.patient.findMany({
          where: { id: { in: pageIds } },
          include: patientListInclude,
        });
        const byId = new Map(unordered.map((patient) => [patient.id, patient]));
        rows = pageIds.flatMap((id) => {
          const patient = byId.get(id);
          return patient ? [patient] : [];
        });
      }
    }

    return {
      total,
      list: rows.map((p) => ({
        id: p.id,
        name: p.name,
        phone: p.phone,
        chartNo: p.chartNo,
        gender: p.gender,
        birthday: p.birthday,
        age: p.age,
        tags: p.tags,
        remark: p.remark,
        createdAt: p.createdAt.toISOString(),
        lastVisitDate: latestVisitDate([
          p.visits[0]?.visitDate,
          p.clinicVisits[0]?.visitDate,
          ...p.orthodontics.map((o) => o.lastVisitDate),
        ]),
      })),
    };
  }

  private async duplicateNames(): Promise<string[]> {
    const rows = await this.prisma.$queryRaw<
      Array<{ name: string }>
    >`SELECT name FROM "Patient" GROUP BY name HAVING COUNT(*) > 1`;
    return rows.map((r) => r.name);
  }

  private async groupWhere(
    group: PatientGroup,
    duplicateNames: string[],
  ): Promise<Prisma.PatientWhereInput> {
    const today = dayjs().format("YYYY-MM-DD");
    if (group === "followUpDue") {
      return {
        followUps: {
          some: { status: "pending", planDate: { lte: today } },
        },
      };
    }
    if (group === "pendingRecord") {
      return {
        clinicVisits: {
          some: {
            status: "booked",
            medicalRecords: { none: {} },
            appointment: { isNot: null },
          },
        },
      };
    }
    if (group === "orthoFollowUpDue") {
      const rows = await this.prisma.orthodonticsPatient.findMany({
        where: {
          category: { not: "completed" },
          lastVisitDate: { not: null },
        },
        select: { patientId: true, category: true, lastVisitDate: true },
      });
      const patientIds = [
        ...new Set(
          rows
            .filter((row) =>
              isOrthodonticsFollowUpDue(
                row.category,
                daysSinceVisit(row.lastVisitDate),
              ),
            )
            .map((row) => row.patientId),
        ),
      ];
      return { id: { in: patientIds } };
    }
    if (group === "pendingTreatment") {
      const rows = await this.prisma.medicalRecord.findMany({
        where: {
          type: "first",
          planItems: {
            some: {
              OR: [
                { lines: { none: {} } },
                { lines: { some: { completions: { none: {} } } } },
              ],
            },
          },
        },
        select: { patientId: true },
      });
      return {
        id: { in: [...new Set(rows.map((row) => row.patientId))] },
      };
    }
    return patientGroupWhere(group, duplicateNames);
  }

  async groups() {
    const duplicateNames = await this.duplicateNames();
    const groupCounts = await Promise.all(
      PATIENT_GROUPS.map(async (group) => {
        const where = await this.groupWhere(group, duplicateNames);
        return this.prisma.patient.count({ where });
      }),
    );
    return {
      groups: PATIENT_GROUPS.map((group, i) => ({
        group,
        count: groupCounts[i],
      })),
    };
  }

  /** 患者身上的标签统一进标签库，避免出现库里没有的标签 */
  private async ensureTags(raw?: string[] | null) {
    const names = normalizeTags(raw);
    if (!names.length) return;
    const existing = await this.prisma.tag.findMany({
      where: { name: { in: names } },
      select: { name: true },
    });
    const known = new Set(existing.map((t) => t.name));
    const missing = names.filter((name) => !known.has(name));
    if (!missing.length) return;
    const max = await this.prisma.tag.aggregate({ _max: { sortOrder: true } });
    const start = (max._max.sortOrder ?? 0) + 1;
    await this.prisma.tag.createMany({
      data: missing.map((name, i) => ({ name, sortOrder: start + i })),
      skipDuplicates: true,
    });
  }

  async tags() {
    const [tags, tagRows] = await Promise.all([
      this.prisma.tag.findMany({
        orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
      }),
      this.prisma.$queryRaw<
        Array<{ tag: string; count: bigint }>
      >`SELECT t AS tag, COUNT(*)::bigint AS count FROM "Patient", unnest("tags") AS t GROUP BY t`,
    ]);
    const counts = new Map(tagRows.map((r) => [r.tag, Number(r.count)]));
    return tags.map((tag) => ({
      ...tag,
      count: counts.get(tag.name) ?? 0,
    }));
  }

  async createTag(dto: CreateTagDto) {
    const name = dto.name.trim();
    if (!name) throw new BadRequestException("请填写标签名称");
    if (await this.prisma.tag.findUnique({ where: { name } })) {
      throw new BadRequestException("标签已存在");
    }
    const max = await this.prisma.tag.aggregate({ _max: { sortOrder: true } });
    return this.prisma.tag.create({
      data: {
        name,
        color: dto.color ?? "#64748b",
        abbreviation: dto.abbreviation?.trim() ?? "",
        sortOrder: (max._max.sortOrder ?? 0) + 1,
      },
    });
  }

  async updateTag(id: number, dto: UpdateTagDto) {
    const tag = await this.prisma.tag.findUnique({ where: { id } });
    if (!tag) throw new NotFoundException("标签不存在");

    const name = dto.name?.trim();
    if (dto.name !== undefined && !name) {
      throw new BadRequestException("请填写标签名称");
    }
    if (name && name !== tag.name) {
      if (await this.prisma.tag.findUnique({ where: { name } })) {
        throw new BadRequestException("标签已存在");
      }
    }

    const data: Prisma.TagUpdateInput = {};
    if (name) data.name = name;
    if (dto.color !== undefined) data.color = dto.color;
    if (dto.abbreviation !== undefined)
      data.abbreviation = dto.abbreviation.trim();
    if (dto.enabled !== undefined) data.enabled = dto.enabled;

    await this.prisma.$transaction(async (tx) => {
      await tx.tag.update({ where: { id }, data });
      if (name && name !== tag.name) {
        await tx.$executeRaw`UPDATE "Patient" SET "tags" = array_replace("tags", ${tag.name}, ${name}) WHERE ${tag.name} = ANY("tags")`;
      }
    });
    return { ok: true };
  }

  async removeTag(id: number) {
    const tag = await this.prisma.tag.findUnique({ where: { id } });
    if (!tag) throw new NotFoundException("标签不存在");
    await this.prisma.$transaction([
      this.prisma
        .$executeRaw`UPDATE "Patient" SET "tags" = array_remove("tags", ${tag.name}) WHERE ${tag.name} = ANY("tags")`,
      this.prisma.tag.delete({ where: { id } }),
    ]);
    return { ok: true };
  }

  async doctors() {
    const users = await this.prisma.user.findMany({
      where: { roles: { some: { bookable: true } } },
      select: { displayName: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
    return [...new Set(users.map((u) => u.displayName.trim()).filter(Boolean))];
  }
  /** 配台护士下拉：仅「可配台」角色人员 */
  async staff() {
    const users = await this.prisma.user.findMany({
      where: { roles: { some: { assistable: true } } },
      select: { displayName: true },
      orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    });
    return [...new Set(users.map((u) => u.displayName.trim()).filter(Boolean))];
  }

  async detail(id: number) {
    const p = await this.prisma.patient.findUnique({
      where: { id },
      include: {
        visits: {
          include: { teeth: { orderBy: { id: "asc" } } },
          orderBy: [{ visitDate: "desc" }, { id: "desc" }],
        },
        pendings: { orderBy: { createdAt: "desc" } },
        orthodontics: { orderBy: { id: "asc" } },
      },
    });
    if (!p) throw new NotFoundException("患者不存在");
    return {
      id: p.id,
      name: p.name,
      phone: p.phone,
      chartNo: p.chartNo,
      gender: p.gender,
      birthday: p.birthday,
      age: p.age,
      tags: p.tags,
      remark: p.remark,
      createdAt: p.createdAt.toISOString(),
      implantVisits: p.visits.map((v) => ({
        id: v.id,
        visitDate: v.visitDate,
        remark: v.remark,
        staff: v.staff,
        teeth: v.teeth.map((t) => ({
          id: t.id,
          toothNo: t.toothNo,
          implantBrand: t.implantBrand,
          implantModel: t.implantModel,
          abutment: t.abutment,
          graft: t.graft,
        })),
      })),
      pendings: p.pendings.map((x) => ({
        id: x.id,
        teeth: x.teeth,
        extractionDate: x.extractionDate,
        remark: x.remark,
      })),
      orthodontics: p.orthodontics.map((o) => ({
        id: o.id,
        category: o.category,
        applianceModel: o.applianceModel,
        lastVisitDate: o.lastVisitDate,
        daysSinceLastVisit: daysSinceVisit(o.lastVisitDate),
        remark: o.remark,
        doctor: o.doctor,
      })),
    };
  }

  async create(dto: SavePatientDto) {
    const data = this.toData(dto);
    if (!data.chartNo) data.chartNo = await this.allocateChartNo();
    const match = patientMatchWhere(data);
    if (match && (await this.prisma.patient.findFirst({ where: match }))) {
      throw new BadRequestException("已有同名且病历号或手机号相同的患者");
    }
    await this.ensureTags(data.tags);
    const p = await this.prisma.patient.create({ data });
    return { id: p.id };
  }

  async update(id: number, dto: SavePatientDto) {
    const existing = await this.prisma.patient.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("患者不存在");
    const data = this.toData(dto);
    if (!data.chartNo) data.chartNo = await this.allocateChartNo();
    await this.ensureTags(data.tags);
    await this.prisma.patient.update({ where: { id }, data });
    return { ok: true };
  }

  async mergePreview(ids: number[]) {
    const rows = await this.prisma.patient.findMany({
      where: { id: { in: ids } },
      include: {
        _count: {
          select: {
            clinicVisits: true,
            medicalRecords: true,
            chargeOrders: true,
            visits: true,
            pendings: true,
            orthodontics: true,
          },
        },
      },
      orderBy: { id: "asc" },
    });
    return rows.map((p) => ({
      id: p.id,
      name: p.name,
      phone: p.phone,
      chartNo: p.chartNo,
      gender: p.gender,
      birthday: p.birthday,
      tags: p.tags,
      remark: p.remark,
      counts: {
        clinicVisits: p._count.clinicVisits,
        medicalRecords: p._count.medicalRecords,
        chargeOrders: p._count.chargeOrders,
        implantVisits: p._count.visits,
        pendings: p._count.pendings,
        orthodontics: p._count.orthodontics,
      },
    }));
  }

  /** 被合并患者的所有记录改挂到保留患者，资料按用户选定的值保存，被合并的档案删除 */
  async merge(dto: MergePatientsDto) {
    const sourceIds = [...new Set(dto.sourceIds)].filter(
      (id) => id !== dto.targetId,
    );
    if (!sourceIds.length) {
      throw new BadRequestException("请至少选择一位要合并的患者");
    }
    const patients = await this.prisma.patient.findMany({
      where: { id: { in: [dto.targetId, ...sourceIds] } },
    });
    if (patients.length !== sourceIds.length + 1) {
      throw new NotFoundException("患者不存在");
    }
    const data = this.toData(dto);
    if (!data.chartNo) data.chartNo = await this.allocateChartNo();
    await this.ensureTags(data.tags);
    const age =
      data.age ??
      [dto.targetId, ...sourceIds]
        .map((id) => patients.find((p) => p.id === id)?.age)
        .find((a) => a != null) ??
      null;
    const move = {
      where: { patientId: { in: sourceIds } },
      data: { patientId: dto.targetId },
    };
    await this.prisma.$transaction(async (tx) => {
      await tx.patientVisit.updateMany(move);
      await tx.medicalRecord.updateMany(move);
      await tx.chargeOrder.updateMany(move);
      await tx.implantVisit.updateMany(move);
      await tx.implantPending.updateMany(move);
      await tx.orthodonticsPatient.updateMany(move);
      await tx.patientImage.updateMany(move);
      await tx.patient.deleteMany({ where: { id: { in: sourceIds } } });
      await tx.patient.update({
        where: { id: dto.targetId },
        data: { ...data, age },
      });
    });
    return { id: dto.targetId };
  }

  /** 连同种植就诊、待种植、正畸记录一起删除（外键级联） */
  async remove(id: number) {
    const existing = await this.prisma.patient.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException("患者不存在");
    const imageKeys = await this.images.removeFilesForPatient(id);
    await this.prisma.patient.delete({ where: { id } });
    this.images.unlinkStorageKeys(imageKeys);
    return { ok: true };
  }
}
