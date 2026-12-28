import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  Query,
} from "@nestjs/common";

import { RequirePermissions } from "../../common/permissions/require-permissions.decorator";
import { SaveMedicalRecordDto } from "./dto/save-medical-record.dto";
import { MedicalRecordsService } from "./medical-records.service";

@Controller("medical-records")
export class MedicalRecordsController {
  constructor(private readonly records: MedicalRecordsService) {}

  @Get()
  @RequirePermissions("record.view")
  list(@Query("patientId", ParseIntPipe) patientId: number) {
    return this.records.list(patientId);
  }

  @Post()
  @RequirePermissions("record.edit")
  create(@Body() dto: SaveMedicalRecordDto) {
    return this.records.create(dto);
  }

  @Put(":id")
  @RequirePermissions("record.edit")
  update(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: SaveMedicalRecordDto,
  ) {
    return this.records.update(id, dto);
  }

  @Delete(":id")
  @RequirePermissions("record.edit")
  remove(@Param("id", ParseIntPipe) id: number) {
    return this.records.remove(id);
  }
}
