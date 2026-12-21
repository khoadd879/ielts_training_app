import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { Level, TestApprovalStatus, TestType } from '@prisma/client';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class GetAllTestQueryDto extends PaginationDto {
  @IsOptional()
  @IsEnum(TestType)
  testType?: TestType;

  @IsOptional()
  @IsEnum(Level)
  level?: Level;

  /**
   * Sub-skill / question type filter:
   * - R/L: QuestionType enum (e.g. TRUE_FALSE_NOT_GIVEN, MATCHING_HEADING)
   * - Writing: TASK1 | TASK2
   * - Speaking: PART1 | PART2 | PART3
   */
  @IsOptional()
  @IsString()
  questionType?: string;

  /** Normalized 1-based part number (1..4 for R/L, 1..2 for Writing, 1..3 for Speaking) */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(4)
  part?: number;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsEnum(TestApprovalStatus)
  approvalStatus?: TestApprovalStatus;
}
