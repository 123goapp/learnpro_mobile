import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsString, MaxLength } from 'class-validator';
import { DeviceCategory } from '../../../common/enums/device-category.enum';
import { Provider } from '../../../common/enums/provider.enum';

export class CreateDeviceDto {
  @ApiProperty({ example: 'device_12345' })
  @IsString()
  @MaxLength(255)
  deviceId: string;

  @ApiProperty({ enum: DeviceCategory, example: DeviceCategory.MOBILE })
  @IsEnum(DeviceCategory)
  deviceCategory: DeviceCategory;

  @ApiProperty({ enum: Provider, example: Provider.APPLE })
  @IsEnum(Provider)
  provider: Provider;
}
