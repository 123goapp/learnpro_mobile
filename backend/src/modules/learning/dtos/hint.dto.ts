import { ApiProperty } from '@nestjs/swagger';

export class HintDemoDto {
  @ApiProperty({
    example: '0e1878d4-a44a-4481-a551-752b543756f6',
    description: 'User ID',
  })
  userId: string;

  @ApiProperty({
    example: 'Hello! My name is Anna. Nice to meet you.',
    description: 'AI message dùng để tạo hint demo',
  })
  aiMessage: string;
}
