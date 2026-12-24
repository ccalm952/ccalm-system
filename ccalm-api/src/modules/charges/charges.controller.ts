import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
} from "@nestjs/common";

import { RequirePermissions } from "../../common/permissions/require-permissions.decorator";
import { ChargesService } from "./charges.service";
import {
  AddChargePaymentDto,
  CollectChargeDto,
  SaveChargeOrderDto,
  UpdateChargeOrderDto,
  UpdateChargePaymentVisitDto,
} from "./dto/charge.dto";

@Controller("charges")
export class ChargesController {
  constructor(private readonly charges: ChargesService) {}

  @Get()
  @RequirePermissions("charge.view")
  list(@Query("patientId", ParseIntPipe) patientId: number) {
    return this.charges.list(patientId);
  }

  @Post()
  @RequirePermissions("charge.edit")
  create(@Body() dto: SaveChargeOrderDto) {
    return this.charges.create(dto);
  }

  @Post("collect")
  @RequirePermissions("charge.edit")
  collect(@Body() dto: CollectChargeDto) {
    return this.charges.collectByVisit(dto);
  }

  @Post("courses/:recordId")
  @RequirePermissions("charge.edit")
  createForCourse(@Param("recordId", ParseIntPipe) recordId: number) {
    return this.charges.createForCourse(recordId);
  }

  @Post("courses/:recordId/sync")
  @RequirePermissions("charge.edit")
  syncForCourse(@Param("recordId", ParseIntPipe) recordId: number) {
    return this.charges.syncForCourse(recordId);
  }

  @Put(":id")
  @RequirePermissions("charge.edit")
  update(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: UpdateChargeOrderDto,
  ) {
    return this.charges.update(id, dto);
  }

  @Post(":id/payments")
  @RequirePermissions("charge.edit")
  addPayment(
    @Param("id", ParseIntPipe) id: number,
    @Body() dto: AddChargePaymentDto,
  ) {
    return this.charges.addPayment(id, dto);
  }

  @Patch(":id/payments/:paymentId")
  @RequirePermissions("charge.edit")
  updatePaymentVisit(
    @Param("id", ParseIntPipe) id: number,
    @Param("paymentId", ParseIntPipe) paymentId: number,
    @Body() dto: UpdateChargePaymentVisitDto,
  ) {
    return this.charges.updatePaymentVisit(id, paymentId, dto);
  }

  @Delete(":id/payments/:paymentId")
  @RequirePermissions("charge.edit")
  removePayment(
    @Param("id", ParseIntPipe) id: number,
    @Param("paymentId", ParseIntPipe) paymentId: number,
  ) {
    return this.charges.removePayment(id, paymentId);
  }

  @Delete(":id")
  @RequirePermissions("charge.edit")
  remove(@Param("id", ParseIntPipe) id: number) {
    return this.charges.remove(id);
  }
}
