import { IsOptional, IsString, Matches } from "class-validator";

export class ReworkLabCaseDto {
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "送工日期格式无效" })
  sentAt?: string;

  @IsOptional()
  @IsString()
  note?: string;
}
