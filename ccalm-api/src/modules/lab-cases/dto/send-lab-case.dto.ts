import { IsOptional, IsString, Matches } from "class-validator";

export class SendLabCaseDto {
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "送工日期格式无效" })
  sentAt?: string;

  @IsOptional()
  @IsString()
  labName?: string;

  @IsOptional()
  @IsString()
  labOrderNo?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "预计回件日期格式无效" })
  expectedReturnDate?: string;
}
