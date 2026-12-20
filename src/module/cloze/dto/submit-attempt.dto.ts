import { IsArray, IsString, MaxLength, ValidateNested, IsUUID } from 'class-validator';
import { Type } from 'class-transformer';

export class AnswerDto {
  @IsUUID()
  idClozeBlank: string;

  @IsString()
  @MaxLength(500)
  userAnswer: string;
}

export class SubmitAttemptDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AnswerDto)
  answers: AnswerDto[];
}
