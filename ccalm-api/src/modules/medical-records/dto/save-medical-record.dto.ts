import { Type } from "class-transformer";
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";

import { MEDICAL_RECORD_TYPES } from "../record-rules";

const FDI_TOOTH_LIST =
  /^$|^(?:[1-4][1-8]|[5-8][1-5])(?:,(?:[1-4][1-8]|[5-8][1-5]))*$/;

export class ToothEntryDto {
  @IsString()
  @Matches(FDI_TOOTH_LIST, {
    message: "牙位只能填 FDI 编号，如11,12,36",
  })
  teeth!: string;

  @IsString()
  text!: string;
}

export class TreatmentEntryDto extends ToothEntryDto {
  @IsOptional()
  @IsBoolean()
  labImpress?: boolean;

  @IsOptional()
  @IsBoolean()
  labSeated?: boolean;

  /** 由种植记录自动写入的行 */
  @IsOptional()
  @IsBoolean()
  implant?: boolean;
}

export class PlanLineDto {
  @IsOptional()
  @IsInt()
  id?: number;

  /** 新编辑必选；旧数据/导入可为 null */
  @IsOptional()
  @IsInt()
  feeItemId?: number | null;

  @IsString()
  name!: string;

  @IsString()
  @Matches(FDI_TOOTH_LIST, {
    message: "牙位只能填 FDI 编号，如11,12,36",
  })
  teeth!: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  unitPrice?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  quantity?: number | null;

  /** 折扣率（%），空表示 100 */
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  discountPercent?: number | null;

  @IsOptional()
  @IsString()
  remark?: string;
}

/** 治疗计划组：牙位 + 收费明细行 */
export class PlanItemDto {
  @IsOptional()
  @IsInt()
  id?: number;

  @IsString()
  @Matches(FDI_TOOTH_LIST, {
    message: "牙位只能填 FDI 编号，如11,12,36",
  })
  teeth!: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PlanLineDto)
  lines!: PlanLineDto[];
}

export class PlanLineCompletionDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  planLineId?: number;

  /** 初诊保存时明细行还没有 id，用本次提交的明细行下标关联 */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  planLineIndex?: number;
}

export class LabImpressionDto {
  @IsString()
  @Matches(FDI_TOOTH_LIST, {
    message: "牙位只能填 FDI 编号，如11,12,36",
  })
  teeth!: string;

  /** fixed | removable | implant_crown */
  @IsOptional()
  @IsString()
  kind?: string;
}

export class LabSeatingDto {
  @IsOptional()
  @IsString()
  @Matches(FDI_TOOTH_LIST, {
    message: "牙位只能填 FDI 编号，如11,12,36",
  })
  teeth?: string;
}

export class SaveMedicalRecordDto {
  @Type(() => Number)
  @IsInt()
  patientId!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  visitId?: number | null;

  /** 为 true 时按病历日期时间新建一次就诊并关联 */
  @IsOptional()
  @IsBoolean()
  createVisit?: boolean;

  @IsIn(MEDICAL_RECORD_TYPES)
  type!: (typeof MEDICAL_RECORD_TYPES)[number];

  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "就诊日期格式无效" })
  visitDate!: string;

  @IsOptional()
  @Matches(/^(\d{2}:\d{2})?$/, { message: "就诊时间格式无效" })
  visitTime?: string;

  @IsString()
  @MinLength(1, { message: "请选择医生" })
  doctor!: string;

  @IsOptional()
  @IsString()
  nurse?: string;

  @IsOptional()
  @IsString()
  chiefComplaint?: string;

  @IsOptional()
  @IsString()
  presentIllness?: string;

  @IsOptional()
  @IsString()
  pastHistory?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ToothEntryDto)
  oralExam?: ToothEntryDto[];

  @IsOptional()
  @IsString()
  auxiliaryExam?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ToothEntryDto)
  diagnosis?: ToothEntryDto[];

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PlanItemDto)
  treatmentPlan?: PlanItemDto[];

  /** 复诊病历关联的治疗计划组 */
  @IsOptional()
  @IsArray()
  @IsInt({ each: true })
  planItemIds?: number[];

  /** 本病历标记完成的治疗计划明细行 */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PlanLineCompletionDto)
  completedPlanLines?: PlanLineCompletionDto[];

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TreatmentEntryDto)
  treatment!: TreatmentEntryDto[];

  @IsOptional()
  @IsString()
  advice?: string;

  @IsOptional()
  @IsString()
  remark?: string;

  /** 处置行勾选「本次取模」：每条建一个待送工加工件 */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LabImpressionDto)
  labImpressions?: LabImpressionDto[];

  /** 处置行勾选「已戴入」：按牙位闭环待戴入件 */
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => LabSeatingDto)
  labSeatings?: LabSeatingDto[];

  /** 病历相关影像，按提交顺序保存 */
  @IsOptional()
  @IsArray()
  @Type(() => Number)
  @IsInt({ each: true })
  imageIds?: number[];
}
