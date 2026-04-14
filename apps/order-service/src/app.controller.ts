import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { AppService } from './app.service';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get('health')
  getHealth() {
    return this.appService.getHealth();
  }

  @Get('metrics')
  async getMetrics(@Res() response: Response) {
    response.setHeader('Content-Type', this.appService.getMetricsContentType());
    response.send(await this.appService.getMetrics());
  }

  @Get('products')
  getProducts() {
    return this.appService.listProducts();
  }

  @Get('campaigns')
  getCampaigns() {
    return this.appService.listCampaigns();
  }

  @Post('campaigns')
  createCampaign(@Body() body: Record<string, unknown>) {
    return this.appService.createCampaign(body);
  }

  @Get('orders')
  getOrders() {
    return this.appService.listOrders();
  }

  @Get('orders/:id')
  getOrder(@Param('id') id: string) {
    return this.appService.getOrder(id);
  }

  @Post('orders')
  createOrder(@Body() body: Record<string, unknown>) {
    return this.appService.createOrder(body);
  }

  @Get('dashboard')
  getDashboard() {
    return this.appService.getDashboard();
  }

  @Get('admin/spike')
  getSpikeStatus() {
    return this.appService.getSpikeStatus();
  }

  @Post('admin/spike')
  runSpike(@Body() body: Record<string, unknown>) {
    return this.appService.runSpike(body);
  }

  @Post('internal/inventory/reserve')
  reserveInventory(@Body() body: Record<string, unknown>) {
    return this.appService.reserveInventory(body);
  }

  @Post('internal/payments/record')
  recordPayment(@Body() body: Record<string, unknown>) {
    return this.appService.recordPayment(body);
  }
}
