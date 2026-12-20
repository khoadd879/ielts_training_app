import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  Min,
} from 'class-validator';

export const ALLOWED_GRAMMAR_EXERCISE_TYPES = [
  'multiple_choice',
  'cloze',
  'error_correction',
  'transformation',
] as const;

export type GrammarExerciseTypeDto =
  (typeof ALLOWED_GRAMMAR_EXERCISE_TYPES)[number];

export class CreateGrammarExerciseDto {
  @IsIn(ALLOWED_GRAMMAR_EXERCISE_TYPES)
  @ApiProperty({
    enum: ALLOWED_GRAMMAR_EXERCISE_TYPES,
    example: 'multiple_choice',
  })
  type!: GrammarExerciseTypeDto;

  @IsObject()
  @IsNotEmpty()
  @ApiProperty({
    description: 'Structured JSON content matching the exercise type',
  })
  content!: Record<string, unknown>;

  @IsOptional()
  @IsInt()
  @Min(0)
  @ApiPropertyOptional({ example: 0 })
  order?: number;
}

export class UpdateGrammarExerciseDto {
  @IsOptional()
  @IsIn(ALLOWED_GRAMMAR_EXERCISE_TYPES)
  @ApiPropertyOptional({ enum: ALLOWED_GRAMMAR_EXERCISE_TYPES })
  type?: GrammarExerciseTypeDto;

  @IsOptional()
  @IsObject()
  @ApiPropertyOptional()
  content?: Record<string, unknown>;

  @IsOptional()
  @IsInt()
  @Min(0)
  @ApiPropertyOptional()
  order?: number;
}
