import { Body, Controller, Get, Post, Res } from '@nestjs/common';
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

  @Post('admin/scenario')
  setScenario(@Body() body: Record<string, unknown>) {
    return this.appService.setScenario(body);
  }
}
