import { IsString, IsNotEmpty, IsOptional, IsInt, Min, Max, ValidateNested, IsArray, ArrayMinSize, IsUUID } from 'class-validator';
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

  @IsOptional()
  @IsString()
  imageUrl?: string;

  @IsArray()
  @ArrayMinSize(1, { message: 'blanks must have at least 1 item' })
  @ValidateNested({ each: true })
  @Type(() => CreateBlankDto)
  // Note: when the request is multipart, this arrives as a JSON string.
  // The controller parses it back to an array before validation runs.
  blanks: CreateBlankDto[];
}
