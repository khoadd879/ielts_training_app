import { ApiProperty } from '@nestjs/swagger';
import { VocabType } from '@prisma/client';
import { IsBoolean, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class CreateVocabSeedDto {
  @ApiProperty({ example: 'ephemeral' })
  @IsString()
  @IsNotEmpty({ message: 'word is required' })
  @MaxLength(100)
  word: string;

  @ApiProperty({ example: 'lasting for a very short time' })
  @IsString()
  @IsNotEmpty({ message: 'meaning is required' })
  meaning: string;

  @ApiProperty({ example: '/ɪˈfem(ə)rəl/', required: false })
  @IsString()
  @IsOptional()
  phonetic?: string;

  @ApiProperty({ example: 'Fame is ephemeral.', required: false })
  @IsString()
  @IsOptional()
  example?: string;

  @ApiProperty({ example: 'https://res.cloudinary.com/demo/image/upload/vocab.jpg', required: false })
  @IsString()
  @IsOptional()
  @MaxLength(1000)
  imageUrl?: string;

  @ApiProperty({ example: '/ɪˈfem(ə)rəl/', required: false })
  @IsString()
  @IsOptional()
  ipa?: string;

  @ApiProperty({ example: 'ADJECTIVE', enum: VocabType })
  @IsEnum(VocabType, { message: 'invalid VocabType' })
  VocabType: VocabType;

  @ApiProperty({ example: 1, default: 1, minimum: 1, maximum: 3 })
  @IsInt()
  @Min(1)
  @Max(3)
  @IsOptional()
  tier?: number = 1;

  @ApiProperty({ example: 500, required: false })
  @IsInt()
  @IsOptional()
  frequencyRank?: number;

  @ApiProperty({ example: true, default: true })
  @IsBoolean()
  @IsOptional()
  isVerified?: boolean = true;
}