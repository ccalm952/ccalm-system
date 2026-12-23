import { Body, Controller, Get, Param, Put } from "@nestjs/common";

import { SaveMedicalPhrasesDto } from "./dto/save-medical-phrases.dto";
import { MedicalPhrasesService } from "./medical-phrases.service";

@Controller("medical-phrases")
export class MedicalPhrasesController {
  constructor(private readonly phrases: MedicalPhrasesService) {}

  @Get()
  list() {
    return this.phrases.list();
  }

  @Put(":field")
  save(@Param("field") field: string, @Body() dto: SaveMedicalPhrasesDto) {
    return this.phrases.save(field, dto);
  }
}
