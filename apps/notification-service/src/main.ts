import { initTracing, servicePort } from '@flash-sale/common-utils';

async function bootstrap() {
  await initTracing('notification-service');
  const { NestFactory } = require('@nestjs/core');
  const { AppModule } = require('./app.module');
  const app = await NestFactory.create(AppModule);
  app.enableCors();
  await app.listen(servicePort(3003));
}
void bootstrap();
