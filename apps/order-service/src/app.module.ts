import { Module } from '@nestjs/common';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DatabaseService } from './database.service';
import { KafkaService } from './kafka.service';

@Module({
  imports: [],
  controllers: [AppController],
  providers: [AppService, DatabaseService, KafkaService],
})
export class AppModule {}
