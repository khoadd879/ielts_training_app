import { IsString, IsNotEmpty, IsOptional, IsInt, Min, Max, ValidateNested, IsArray, IsUUID } from 'class-validator';
import { Type } from 'class-transformer';

export class CreateBlankDto {
  @IsInt()
  @Min(1)
  position: number;

  @IsOptional()
  @IsUUID()
  idVocabSeed?: string;

  @IsOptional()
  @IsString()
  correctAnswer?: string;
}

export class CreatePassageDto {
  @IsString()
  @IsNotEmpty()
  title: string;

  @IsString()
  @IsNotEmpty()
  passageText: string;

  @IsOptional()
  @IsUUID()
  idTopic?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3)
  difficulty?: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateBlankDto)
  blanks: CreateBlankDto[];
}
