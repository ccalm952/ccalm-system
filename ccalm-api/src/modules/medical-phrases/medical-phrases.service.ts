import { BadRequestException, Injectable } from "@nestjs/common";

import { PrismaService } from "../../prisma/prisma.service";
import { SaveMedicalPhrasesDto } from "./dto/save-medical-phrases.dto";
import {
  isMedicalPhraseField,
  normalizeMedicalPhraseGroups,
  parseMedicalPhraseGroups,
  type MedicalPhraseField,
  type MedicalPhraseGroup,
} from "./medical-phrase-options";

@Injectable()
export class MedicalPhrasesService {
  constructor(private readonly prisma: PrismaService) {}

  async list() {
    const rows = await this.prisma.medicalPhraseConfig.findMany();
    const phrases: Partial<Record<MedicalPhraseField, MedicalPhraseGroup[]>> =
      {};
    for (const row of rows) {
      if (!isMedicalPhraseField(row.field)) continue;
      phrases[row.field] = parseMedicalPhraseGroups(row.groups);
    }
    return { phrases };
  }

  async save(field: string, dto: SaveMedicalPhrasesDto) {
    if (!isMedicalPhraseField(field)) {
      throw new BadRequestException("病历字段无效");
    }
    const groups = normalizeMedicalPhraseGroups(dto.groups);
    await this.prisma.medicalPhraseConfig.upsert({
      where: { field },
      create: { field, groups },
      update: { groups },
    });
    return { field, groups };
  }
}
