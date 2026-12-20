import { PartialType } from '@nestjs/swagger';
import { CreateVocabSeedDto } from './create-vocab-seed.dto';

export class UpdateVocabSeedDto extends PartialType(CreateVocabSeedDto) {}