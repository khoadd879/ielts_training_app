import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsNotEmpty, IsString, Matches, ValidateNested } from 'class-validator';

export class SubmitGrammarAnswerDto {
  @IsString()
  @IsNotEmpty()
  idExercise: string;

  @IsString()
  @Matches(/\S/)
  userAnswer: string;
}

class GrammarPracticeAnswerDto {
  @IsString()
  @IsNotEmpty()
  exerciseId: string;

  @IsString()
  @Matches(/\S/)
  userAnswer: string;
}

export class SubmitGrammarPracticeDto {
  @IsString()
  @IsNotEmpty()
  idUser: string;

  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => GrammarPracticeAnswerDto)
  answers: GrammarPracticeAnswerDto[];
}
