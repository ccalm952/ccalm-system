import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
} from "@nestjs/common";

import { CreateLabCaseDto } from "./dto/create-lab-case.dto";
import { ReturnLabCaseDto } from "./dto/return-lab-case.dto";
import { ReworkLabCaseDto } from "./dto/rework-lab-case.dto";
import { SendLabCaseDto } from "./dto/send-lab-case.dto";
import { LabCasesService } from "./lab-cases.service";

@Controller("lab-cases")
export class LabCasesController {
  constructor(private readonly labCases: LabCasesService) {}

  @Get()
  list(
    @Query("patientId") patientId?: string,
    @Query("status") status?: string,
    @Query("openOnly") openOnly?: string,
  ) {
    let parsedPatientId: number | undefined;
    if (patientId) {
      parsedPatientId = Number(patientId);
      if (!Number.isInteger(parsedPatientId)) {
        throw new BadRequestException("患者参数无效");
      }
    }
    return this.labCases.list({
      patientId: parsedPatientId,
      status: status?.trim() || undefined,
      openOnly: openOnly === "1" || openOnly === "true",
    });
  }

  @Post()
  create(@Body() dto: CreateLabCaseDto) {
    return this.labCases.create(dto);
  }

  @Post(":id/send")
  send(@Param("id", ParseIntPipe) id: number, @Body() dto: SendLabCaseDto) {
    return this.labCases.send(id, dto);
  }

  @Post(":id/return")
  markReturned(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: ReturnLabCaseDto,
  ) {
    return this.labCases.markReturned(id, dto);
  }

  @Post(":id/rework")
  rework(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: ReworkLabCaseDto,
  ) {
    return this.labCases.rework(id, dto);
  }

  @Post(":id/cancel")
  cancel(@Param("id", ParseIntPipe) id: number) {
    return this.labCases.cancel(id);
  }
}
