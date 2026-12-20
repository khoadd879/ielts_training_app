import { ApiProperty } from '@nestjs/swagger';
import { AccountType, Gender, Level, Role } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsNotEmpty,
  IsNumberString,
  IsOptional,
  Length,
} from 'class-validator';

export class UpdateUserDto {
  @IsOptional()
  @ApiProperty({ example: 'John Doe', required: false })
  nameUser?: string;

  @ApiProperty({ example: 'example@gmail.com', required: false })
  @IsOptional()
  @IsNotEmpty()
  @IsEmail()
  email?: string;

  @ApiProperty({ example: 'USER', enum: Role, required: false })
  @IsOptional()
  @IsEnum(Role)
  role?: Role;

  @ApiProperty({ example: 'http://example.com/avatar.jpg', required: false })
  @IsOptional()
  avatar?: string;

  @ApiProperty({ example: '1234567890', required: false })
  @IsNumberString({}, { message: 'Số điện thoại chỉ được chứa các chữ số' })
  @Length(10, 12, {
    message: 'Số điện thoại phải có độ dài từ 10 đến 12 ký tự',
  })
  @IsOptional()
  phoneNumber?: string;

  @ApiProperty({ example: 'Male', enum: Gender, required: false })
  @IsOptional()
  @IsEnum(Gender)
  gender?: Gender;

  @IsOptional()
  @ApiProperty({ example: 'Mid', enum: Level, nullable: true, required: false })
  level?: Level | null;

  @ApiProperty({ example: '123 Main St, City, Country', required: false })
  @IsOptional()
  address?: string;

  @ApiProperty({ example: 'USER', enum: AccountType, required: false })
  @IsOptional()
  @IsEnum(AccountType)
  accountType?: AccountType;

  @IsOptional()
  password?: string;

  @ApiProperty({ example: true, required: false })
  @IsOptional()
  @Transform(({ obj, key, value }) => {
    const raw = obj && key in obj ? obj[key] : value;
    if (raw === undefined || raw === null || raw === '') return undefined;
    if (typeof raw === 'boolean') return raw;
    if (typeof raw === 'string') {
      const normalized = raw.trim().toLowerCase();
      if (normalized === 'true' || normalized === '1') return true;
      if (normalized === 'false' || normalized === '0') return false;
    }
    return raw;
  })
  @IsBoolean()
  isActive?: boolean;
}
