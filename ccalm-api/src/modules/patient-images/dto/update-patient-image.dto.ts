import { Type } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  ValidateIf,
} from "class-validator";

import { PATIENT_IMAGE_CATEGORIES } from "../image-categories";

export class UpdatePatientImageDto {
  @IsOptional()
  @IsIn(PATIENT_IMAGE_CATEGORIES)
  category?: (typeof PATIENT_IMAGE_CATEGORIES)[number];

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  subcategory?: string | null;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @Type(() => Number)
  @IsInt()
  visitId?: number | null;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "影像日期格式无效" })
  takenDate?: string;

  @IsOptional()
  @IsString()
  remark?: string;
}
