import { Module } from "@nestjs/common";

import { MedicalPhrasesController } from "./medical-phrases.controller";
import { MedicalPhrasesService } from "./medical-phrases.service";

@Module({
  controllers: [MedicalPhrasesController],
  providers: [MedicalPhrasesService],
})
export class MedicalPhrasesModule {}
