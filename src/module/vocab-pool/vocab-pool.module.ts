import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { VocabPoolController } from './vocab-pool.controller';
import { VocabPoolService } from './vocab-pool.service';

@Module({
  imports: [DatabaseModule],
  controllers: [VocabPoolController],
  providers: [VocabPoolService],
  exports: [VocabPoolService],
})
export class VocabPoolModule {}