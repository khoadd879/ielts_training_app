import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean } from 'class-validator';

export class ToggleSubscriptionPackageActiveDto {
  @ApiProperty({ example: true })
  @Transform(({ obj, key, value }) => {
    const raw = obj && key in obj ? obj[key] : value;
    if (typeof raw === 'boolean') return raw;
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return raw;
  })
  @IsBoolean()
  isActive: boolean;
}
