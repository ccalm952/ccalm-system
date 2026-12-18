import { IsIn, IsOptional, Matches } from "class-validator";

import { LAB_CASE_RETURN_PURPOSES } from "../lab-case-options";

export class ReturnLabCaseDto {
  @IsIn(LAB_CASE_RETURN_PURPOSES, {
    message: "请选择回件目的：试基台 / 试内冠 / 待戴入",
  })
  purpose!: (typeof LAB_CASE_RETURN_PURPOSES)[number];

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: "回件日期格式无效" })
  returnedAt?: string;
}
