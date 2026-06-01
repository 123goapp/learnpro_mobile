import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto/pagination-query.dto';
import { DeviceCategory } from '../../../common/enums/device-category.enum';
import { Provider } from '../../../common/enums/provider.enum';

export class QueryDeviceDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: 'device_12345' })
  @IsOptional()
  @IsString()
  deviceId?: string;

  @ApiPropertyOptional({ enum: DeviceCategory, example: DeviceCategory.MOBILE })
  @IsOptional()
  @IsEnum(DeviceCategory)
  deviceCategory?: DeviceCategory;

  @ApiPropertyOptional({ enum: Provider })
  @IsOptional()
  @IsEnum(Provider)
  provider?: Provider;
}
