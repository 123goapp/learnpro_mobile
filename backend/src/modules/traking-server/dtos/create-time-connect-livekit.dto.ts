import { ApiProperty } from '@nestjs/swagger';
import { LearningLivekit } from 'src/common/enums/learning-livekit.enum';
import { PaymentStatus } from 'src/common/enums/payment-status.enum';

export class CreateTimeConnectLivekitDto {
  @ApiProperty()
  userId: string;

  @ApiProperty()
  timeConnect: number;

  @ApiProperty({ enum: LearningLivekit })
  typeLivekit: LearningLivekit;

  @ApiProperty({ enum: PaymentStatus })
  paymentStatus: PaymentStatus;

  @ApiProperty({ required: false })
  isError?: boolean;
}
