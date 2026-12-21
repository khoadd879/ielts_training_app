import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class RejectTestDto {
  @ApiProperty({ example: 'Thiếu file audio ở Part 2 và đáp án câu 14 bị trùng' })
  @IsString()
  @IsNotEmpty({ message: 'Vui lòng nhập lý do từ chối đề thi' })
  @MaxLength(1000)
  reason: string;
}
