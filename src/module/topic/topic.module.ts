import { Module } from '@nestjs/common';
import { TopicService } from './topic.service';
import { TopicController } from './topic.controller';
import { AdminTopicController } from './admin/admin-topic.controller';
import { AdminTopicService } from './admin/admin-topic.service';
import { DatabaseModule } from 'src/database/database.module';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [DatabaseModule, UsersModule],
  controllers: [TopicController, AdminTopicController],
  providers: [TopicService, AdminTopicService],
})
export class TopicModule {}
