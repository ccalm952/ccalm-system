import { Module } from "@nestjs/common";

import { ReportsModule } from "../reports/reports.module";
import { SalaryController } from "./salary.controller";
import { SalaryService } from "./salary.service";
import { SalaryUnlockService } from "./salary-unlock.service";

@Module({
  imports: [ReportsModule],
  controllers: [SalaryController],
  providers: [SalaryService, SalaryUnlockService],
})
export class SalaryModule {}
