import { ApiPropertyOptional } from '@nestjs/swagger';
import { PaginationQueryDto } from 'src/common/dto/pagination-query.dto';
import { LearningLivekit } from 'src/common/enums/learning-livekit.enum';
import { PaymentStatus } from 'src/common/enums/payment-status.enum';

export class QueryTimeLivekitDto extends PaginationQueryDto {
  @ApiPropertyOptional()
  userId?: string;

  @ApiPropertyOptional()
  email?: string;

  @ApiPropertyOptional()
  name?: string;

  @ApiPropertyOptional({ enum: LearningLivekit })
  typeLivekit?: LearningLivekit;

  @ApiPropertyOptional({ enum: PaymentStatus })
  paymentStatus?: PaymentStatus;

  @ApiPropertyOptional()
  isError?: boolean;

  @ApiPropertyOptional()
  fromDate?: string;

  @ApiPropertyOptional()
  toDate?: string;
}
