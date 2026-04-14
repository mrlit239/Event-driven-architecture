import { initTracing, servicePort } from '@flash-sale/common-utils';

async function bootstrap() {
  await initTracing('order-service');
  const { NestFactory } = require('@nestjs/core');
  const { AppModule } = require('./app.module');
  const app = await NestFactory.create(AppModule);
  app.enableCors();
  await app.listen(servicePort(3000));
  const server = app.getHttpServer();
  server.keepAliveTimeout = 65000;
  server.headersTimeout = 66000;
}
void bootstrap();
