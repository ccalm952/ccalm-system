import { Type } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
} from "class-validator";

import { LAB_CASE_KINDS } from "../lab-case-options";

const FDI_TOOTH_LIST =
  /^$|^(?:[1-4][1-8]|[5-8][1-5])(?:,(?:[1-4][1-8]|[5-8][1-5]))*$/;

export class CreateLabCaseDto {
  @Type(() => Number)
  @IsInt()
  patientId!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  impressRecordId?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  impressVisitId?: number | null;

  @IsOptional()
  @IsString()
  @Matches(FDI_TOOTH_LIST, {
    message: "牙位只能填 FDI 编号，如 11,12,36",
  })
  teeth?: string;

  @IsOptional()
  @IsIn(LAB_CASE_KINDS)
  kind?: (typeof LAB_CASE_KINDS)[number];

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "取模日期格式无效" })
  impressedAt!: string;

  @IsOptional()
  @IsString()
  doctor?: string;

  @IsOptional()
  @IsString()
  note?: string;
}
