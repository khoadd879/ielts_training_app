import { Module } from '@nestjs/common';
import { ClozeService } from './cloze.service';
import { ClozeController } from './cloze.controller';
import { AdminClozeController } from './admin/admin-cloze.controller';
import { AdminClozeService } from './admin/admin-cloze.service';
import { VocabularyModule } from '../vocabulary/vocabulary.module';
import { DatabaseModule } from '../../database/database.module';
import { CloudinaryModule } from '../../cloudinary/cloudinary.module';

@Module({
  imports: [DatabaseModule, VocabularyModule, CloudinaryModule],
  controllers: [ClozeController, AdminClozeController],
  providers: [ClozeService, AdminClozeService],
  exports: [ClozeService],
})
export class ClozeModule {}
