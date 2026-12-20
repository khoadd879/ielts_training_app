import { PartialType } from '@nestjs/mapped-types';
import { CreatePassageDto } from './create-passage.dto';
import { IsBoolean, IsOptional } from 'class-validator';

export class UpdatePassageDto extends PartialType(CreatePassageDto) {
  @IsOptional()
  @IsBoolean()
  imageRemoved?: boolean;
}
