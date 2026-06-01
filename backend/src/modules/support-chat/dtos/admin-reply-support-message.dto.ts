import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import { CreateSupportMessageDto } from './create-support-message.dto';

export class AdminReplySupportMessageDto extends CreateSupportMessageDto {
  @ApiProperty({ example: '2f6a0de4-3f38-4c0f-9d31-99d409798b8f' })
  @IsUUID()
  conversationId: string;
}
