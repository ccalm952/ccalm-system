import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Put,
  Req,
} from "@nestjs/common";
import type { Request } from "express";

import { RequirePermissions } from "../../common/permissions/require-permissions.decorator";
import { actor } from "../../common/request-auth";
import { SaveSalarySheetBodyDto } from "./dto/save-salary-sheet-body.dto";
import { SalaryUnlockDto } from "./dto/salary-unlock.dto";
import { SalaryService } from "./salary.service";
import { SalaryUnlockService } from "./salary-unlock.service";

@Controller("salary")
@RequirePermissions("salary.view")
export class SalaryController {
  constructor(
    private readonly salary: SalaryService,
    private readonly salaryUnlock: SalaryUnlockService,
  ) {}

  private assertSalaryAccess(req: Request) {
    const a = actor(req);
    const token = req.header("x-salary-token") ?? undefined;
    this.salaryUnlock.assertUnlocked(a.userId, token);
    return a;
  }

  @Post("unlock")
  async unlock(@Req() req: Request, @Body() dto: SalaryUnlockDto) {
    const a = actor(req);
    this.salaryUnlock.verifyPassword(dto.password);
    return await this.salaryUnlock.issueUnlockToken(a.userId);
  }

  @Get("months")
  async listMonths(@Req() req: Request) {
    this.assertSalaryAccess(req);
    return await this.salary.listMonths();
  }

  @Get("default")
  async getDefault(@Req() req: Request) {
    this.assertSalaryAccess(req);
    return await this.salary.getDefaultTemplate();
  }

  @Put("default")
  async saveDefault(@Req() req: Request, @Body() body: SaveSalarySheetBodyDto) {
    this.assertSalaryAccess(req);
    return await this.salary.saveDefaultTemplate(body.data);
  }

  @Get("settings")
  async getSettings(@Req() req: Request) {
    this.assertSalaryAccess(req);
    return await this.salary.getGlobalSettings();
  }

  @Put("settings")
  async saveSettings(
    @Req() req: Request,
    @Body() body: SaveSalarySheetBodyDto,
  ) {
    this.assertSalaryAccess(req);
    return await this.salary.saveGlobalSettings(body.data);
  }

  @Get("doctor-shares/:month")
  async doctorShares(@Req() req: Request, @Param("month") month: string) {
    this.assertSalaryAccess(req);
    return await this.salary.doctorShares(month);
  }

  @Get(":month")
  async getMonth(@Req() req: Request, @Param("month") month: string) {
    this.assertSalaryAccess(req);
    return await this.salary.getMonth(month);
  }

  @Put(":month")
  async saveMonth(
    @Req() req: Request,
    @Param("month") month: string,
    @Body() body: SaveSalarySheetBodyDto,
  ) {
    this.assertSalaryAccess(req);
    return await this.salary.saveMonth({ month, data: body.data });
  }

  @Delete(":month")
  async deleteMonth(@Req() req: Request, @Param("month") month: string) {
    this.assertSalaryAccess(req);
    return await this.salary.deleteMonth(month);
  }
}
