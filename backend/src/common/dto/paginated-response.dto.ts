import { ApiProperty } from '@nestjs/swagger';
import { PaginatedResult } from '../interfaces/paginated-result.interface';

export class PaginatedResponseDto<T> {
  @ApiProperty({ example: true })
  success: boolean;

  @ApiProperty({ example: 'Fetched successfully' })
  message: string;

  @ApiProperty({
    example: {
      items: [],
      meta: {
        page: 1,
        limit: 10,
        totalItems: 100,
        totalPages: 10,
        hasNextPage: true,
        hasPreviousPage: false,
      },
    },
  })
  data: PaginatedResult<T>;
}
