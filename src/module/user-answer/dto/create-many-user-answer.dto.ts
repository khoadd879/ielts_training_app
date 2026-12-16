import { ApiProperty } from '@nestjs/swagger';
import { IsArray, IsBoolean, IsOptional, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { CreateUserAnswerDto } from './create-user-answer.dto';

export class CreateManyUserAnswerDto {
  @IsArray()
  @ValidateNested({ each: true })
  @ApiProperty({ type: [CreateUserAnswerDto] })
  @Type(() => CreateUserAnswerDto)
  answers: CreateUserAnswerDto[];

  @IsOptional()
  @IsBoolean()
  replace?: boolean;
}
