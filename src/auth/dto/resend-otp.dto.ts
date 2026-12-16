import { OTPType } from '@prisma/client';
import { IsEmail, IsEnum } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ResendOtpDTO {
  @ApiProperty({ example: 'user@gmail.com' })
  @IsEmail()
  email: string;

  @ApiProperty({ example: 'OTP', enum: ['OTP', 'RESET_LINK'], default: 'OTP' })
  @IsEnum(OTPType)
  type: OTPType = OTPType.OTP;
}
