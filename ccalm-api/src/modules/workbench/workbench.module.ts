import { Module } from "@nestjs/common";

import { FollowUpsModule } from "../follow-ups/follow-ups.module";
import { LabCasesModule } from "../lab-cases/lab-cases.module";
import { WorkbenchController } from "./workbench.controller";
import { WorkbenchService } from "./workbench.service";

@Module({
  imports: [FollowUpsModule, LabCasesModule],
  controllers: [WorkbenchController],
  providers: [WorkbenchService],
})
export class WorkbenchModule {}
