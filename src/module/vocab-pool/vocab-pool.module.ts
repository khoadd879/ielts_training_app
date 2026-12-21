import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module';
import { CloudinaryModule } from '../../cloudinary/cloudinary.module';
import { VocabPoolController } from './vocab-pool.controller';
import { VocabPoolService } from './vocab-pool.service';

@Module({
  imports: [DatabaseModule, CloudinaryModule],
  controllers: [VocabPoolController],
  providers: [VocabPoolService],
  exports: [VocabPoolService],
})
export class VocabPoolModule {}