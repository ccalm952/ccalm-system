import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  StreamableFile,
  UploadedFiles,
  UseInterceptors,
} from "@nestjs/common";
import { FilesInterceptor } from "@nestjs/platform-express";
import type { Request } from "express";
import { memoryStorage } from "multer";

import { actor } from "../../common/request-auth";
import { UpdatePatientImageDto } from "./dto/update-patient-image.dto";
import {
  FILE_MIME_EXTENSIONS,
  IMAGE_MIME_EXTENSIONS,
  PATIENT_IMAGE_MAX_BYTES,
  PATIENT_IMAGE_MAX_COUNT,
} from "./image-categories";
import { PatientImagesService } from "./patient-images.service";

function parseOptionalInt(raw: unknown) {
  if (raw == null || raw === "") return undefined;
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    throw new BadRequestException("参数无效");
  }
  return n;
}

@Controller("patient-images")
export class PatientImagesController {
  constructor(private readonly images: PatientImagesService) {}

  @Get()
  list(@Query("patientId", ParseIntPipe) patientId: number) {
    return this.images.list(patientId);
  }

  @Post()
  @UseInterceptors(
    FilesInterceptor("files", PATIENT_IMAGE_MAX_COUNT, {
      storage: memoryStorage(),
      limits: { fileSize: PATIENT_IMAGE_MAX_BYTES },
      fileFilter: (_req, file, cb) => {
        if (
          !IMAGE_MIME_EXTENSIONS.has(file.mimetype) &&
          !FILE_MIME_EXTENSIONS.has(file.mimetype)
        ) {
          cb(new BadRequestException("仅支持图片和 PDF 文件"), false);
          return;
        }
        cb(null, true);
      },
    }),
  )
  upload(
    @Req() req: Request,
    @UploadedFiles() files: Express.Multer.File[] | undefined,
    @Body()
    body: {
      patientId?: string;
      category?: string;
      subcategory?: string;
      visitId?: string;
      takenDate?: string;
      allowPdf?: string;
    },
  ) {
    const patientId = Number(body.patientId);
    if (!Number.isInteger(patientId) || patientId <= 0) {
      throw new BadRequestException("患者参数无效");
    }
    return this.images.upload({
      patientId,
      category: body.category ?? "",
      subcategory: body.subcategory,
      visitId: parseOptionalInt(body.visitId),
      takenDate: body.takenDate,
      allowPdf: body.allowPdf === "1" || body.allowPdf === "true",
      createdById: actor(req).userId,
      files: files ?? [],
    });
  }

  @Get(":id/file")
  @Header("Cache-Control", "private, max-age=3600")
  async file(@Param("id", ParseIntPipe) id: number) {
    const file = await this.images.file(id);
    const encoded = encodeURIComponent(file.originalName);
    return new StreamableFile(file.stream, {
      type: file.mimeType,
      disposition: `inline; filename*=UTF-8''${encoded}`,
    });
  }

  @Get(":id/thumb")
  @Header("Cache-Control", "private, max-age=3600")
  async thumb(@Param("id", ParseIntPipe) id: number) {
    const file = await this.images.thumb(id);
    const encoded = encodeURIComponent(file.originalName);
    return new StreamableFile(file.stream, {
      type: file.mimeType,
      disposition: `inline; filename*=UTF-8''${encoded}`,
    });
  }

  @Patch(":id")
  update(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpdatePatientImageDto,
  ) {
    return this.images.update(id, dto);
  }

  @Delete(":id")
  remove(@Param("id", ParseIntPipe) id: number) {
    return this.images.remove(id);
  }
}
