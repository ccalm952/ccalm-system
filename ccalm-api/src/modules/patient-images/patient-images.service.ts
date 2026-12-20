import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, unlinkSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";

import { API_ROOT } from "../../common/api-root";
import { PrismaService } from "../../prisma/prisma.service";
import { UpdatePatientImageDto } from "./dto/update-patient-image.dto";
import {
  decodeUploadName,
  extensionForMime,
  isPatientImageCategory,
  isPatientImageSubcategory,
} from "./image-categories";
import {
  isPatientImageMime,
  THUMB_MIME,
  thumbStorageKey,
  writeThumbnail,
} from "./image-thumbs";

const uploadDir = path.join(API_ROOT, "uploads", "patient-images");

@Injectable()
export class PatientImagesService {
  private readonly thumbJobs = new Map<string, Promise<void>>();

  constructor(private readonly prisma: PrismaService) {}

  private filePath(storageKey: string) {
    return path.join(uploadDir, storageKey);
  }

  private unlinkIfExists(dest: string) {
    if (existsSync(dest)) unlinkSync(dest);
  }

  private unlinkImageFiles(storageKey: string) {
    this.unlinkIfExists(this.filePath(storageKey));
    this.unlinkIfExists(this.filePath(thumbStorageKey(storageKey)));
  }

  private async ensureThumb(storageKey: string) {
    const dest = this.filePath(thumbStorageKey(storageKey));
    if (existsSync(dest)) return dest;
    let job = this.thumbJobs.get(storageKey);
    if (!job) {
      job = writeThumbnail(this.filePath(storageKey), dest).finally(() => {
        this.thumbJobs.delete(storageKey);
      });
      this.thumbJobs.set(storageKey, job);
    }
    await job;
    return dest;
  }

  private mapRow(row: {
    id: number;
    patientId: number;
    visitId: number | null;
    category: string;
    subcategory: string;
    takenDate: string;
    takenTime: string;
    originalName: string;
    mimeType: string;
    size: number;
    remark: string;
    createdAt: Date;
  }) {
    return {
      id: row.id,
      patientId: row.patientId,
      visitId: row.visitId,
      category: row.category,
      subcategory: row.subcategory,
      takenDate: row.takenDate,
      takenTime: row.takenTime,
      originalName: row.originalName,
      mimeType: row.mimeType,
      size: row.size,
      remark: row.remark,
      createdAt: row.createdAt.toISOString(),
    };
  }

  async list(patientId: number) {
    const patient = await this.prisma.patient.findUnique({
      where: { id: patientId },
      select: { id: true },
    });
    if (!patient) throw new NotFoundException("患者不存在");
    const rows = await this.prisma.patientImage.findMany({
      where: { patientId },
      orderBy: [{ takenDate: "desc" }, { takenTime: "desc" }, { id: "desc" }],
    });
    const usedBytes = rows.reduce((sum, row) => sum + row.size, 0);
    return { usedBytes, images: rows.map((row) => this.mapRow(row)) };
  }

  async upload(params: {
    patientId: number;
    category: string;
    subcategory?: string;
    visitId?: number;
    takenDate?: string;
    allowPdf: boolean;
    createdById: string;
    files: Express.Multer.File[];
  }) {
    if (!params.files.length) {
      throw new BadRequestException("请选择要上传的文件");
    }
    if (!isPatientImageCategory(params.category)) {
      throw new BadRequestException("影像分类无效");
    }
    const subcategory = (params.subcategory ?? "").trim();
    if (!isPatientImageSubcategory(params.category, subcategory)) {
      throw new BadRequestException("影像小类无效");
    }
    const patient = await this.prisma.patient.findUnique({
      where: { id: params.patientId },
      select: { id: true },
    });
    if (!patient) throw new NotFoundException("患者不存在");

    let takenDate = params.takenDate?.trim() ?? "";
    let takenTime = "";
    let visitId: number | null = null;
    if (params.visitId != null) {
      const visit = await this.prisma.patientVisit.findUnique({
        where: { id: params.visitId },
      });
      if (!visit || visit.patientId !== params.patientId) {
        throw new BadRequestException("就诊记录无效");
      }
      visitId = visit.id;
      if (!takenDate) takenDate = visit.visitDate;
      takenTime = visit.startTime;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(takenDate)) {
      throw new BadRequestException("请选择影像日期");
    }

    mkdirSync(uploadDir, { recursive: true });
    const created = [];
    const written: string[] = [];
    try {
      for (const file of params.files) {
        const ext = extensionForMime(file.mimetype, params.allowPdf);
        if (!ext) {
          throw new BadRequestException(
            params.allowPdf
              ? "仅支持图片和 PDF 文件"
              : "仅支持 jpg、png、webp、gif、bmp、tif 图片",
          );
        }
        const storageKey = `${randomUUID()}${ext}`;
        const dest = this.filePath(storageKey);
        await writeFile(dest, file.buffer);
        written.push(dest);
        if (isPatientImageMime(file.mimetype)) {
          const thumbDest = this.filePath(thumbStorageKey(storageKey));
          await writeThumbnail(dest, thumbDest);
          written.push(thumbDest);
        }
        const row = await this.prisma.patientImage.create({
          data: {
            patientId: params.patientId,
            visitId,
            category: params.category,
            subcategory,
            takenDate,
            takenTime,
            originalName: decodeUploadName(file.originalname || ""),
            mimeType: file.mimetype,
            size: file.size,
            storageKey,
            createdById: params.createdById,
          },
        });
        created.push(this.mapRow(row));
      }
    } catch (e) {
      for (const dest of written) {
        this.unlinkIfExists(dest);
      }
      if (created.length) {
        await this.prisma.patientImage.deleteMany({
          where: { id: { in: created.map((row) => row.id) } },
        });
      }
      throw e;
    }
    return created;
  }

  async update(id: number, dto: UpdatePatientImageDto) {
    const row = await this.prisma.patientImage.findUnique({ where: { id } });
    if (!row) throw new NotFoundException("影像不存在");

    let visitId = row.visitId;
    let takenDate = dto.takenDate ?? row.takenDate;
    let takenTime = row.takenTime;
    if (dto.visitId !== undefined) {
      if (dto.visitId == null) {
        visitId = null;
      } else {
        const visit = await this.prisma.patientVisit.findUnique({
          where: { id: dto.visitId },
        });
        if (!visit || visit.patientId !== row.patientId) {
          throw new BadRequestException("就诊记录无效");
        }
        visitId = visit.id;
        if (dto.takenDate == null) takenDate = visit.visitDate;
        takenTime = visit.startTime;
      }
    }

    const category = dto.category ?? row.category;
    if (!isPatientImageCategory(category)) {
      throw new BadRequestException("影像分类无效");
    }
    const subcategory =
      dto.subcategory !== undefined
        ? (dto.subcategory ?? "").trim()
        : dto.category != null && dto.category !== row.category
          ? ""
          : row.subcategory;
    if (!isPatientImageSubcategory(category, subcategory)) {
      throw new BadRequestException("影像小类无效");
    }

    const updated = await this.prisma.patientImage.update({
      where: { id },
      data: {
        category,
        subcategory,
        visitId,
        takenDate,
        takenTime,
        remark: dto.remark != null ? dto.remark.trim() : row.remark,
      },
    });
    return this.mapRow(updated);
  }

  async file(id: number) {
    const row = await this.prisma.patientImage.findUnique({ where: { id } });
    if (!row) throw new NotFoundException("影像不存在");
    const dest = this.filePath(row.storageKey);
    if (!existsSync(dest)) throw new NotFoundException("影像文件不存在");
    return {
      stream: createReadStream(dest),
      mimeType: row.mimeType,
      originalName: row.originalName || row.storageKey,
    };
  }

  async thumb(id: number) {
    const row = await this.prisma.patientImage.findUnique({ where: { id } });
    if (!row) throw new NotFoundException("影像不存在");
    if (!isPatientImageMime(row.mimeType)) {
      throw new BadRequestException("该文件没有缩略图");
    }
    const original = this.filePath(row.storageKey);
    if (!existsSync(original)) throw new NotFoundException("影像文件不存在");
    const dest = await this.ensureThumb(row.storageKey);
    return {
      stream: createReadStream(dest),
      mimeType: THUMB_MIME,
      originalName: `${row.originalName || row.storageKey}.thumb.jpg`,
    };
  }

  async remove(id: number) {
    const row = await this.prisma.patientImage.findUnique({ where: { id } });
    if (!row) throw new NotFoundException("影像不存在");
    await this.prisma.patientImage.delete({ where: { id } });
    this.unlinkImageFiles(row.storageKey);
    return { ok: true };
  }

  async removeFilesForPatient(patientId: number) {
    const rows = await this.prisma.patientImage.findMany({
      where: { patientId },
      select: { storageKey: true },
    });
    return rows.map((row) => row.storageKey);
  }

  unlinkStorageKeys(keys: string[]) {
    for (const key of keys) {
      this.unlinkImageFiles(key);
    }
  }
}
