import { Module } from "@nestjs/common";

import { PatientImagesModule } from "../patient-images/patient-images.module";
import { PatientsController } from "./patients.controller";
import { PatientsService } from "./patients.service";

@Module({
  imports: [PatientImagesModule],
  controllers: [PatientsController],
  providers: [PatientsService],
})
export class PatientsModule {}
