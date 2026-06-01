import { SelectQueryBuilder } from 'typeorm';
import { PaginationQueryDto } from '../dto/pagination-query.dto';
import { PaginatedResult } from '../interfaces/paginated-result.interface';

export async function buildPagination<T>(
  qb: SelectQueryBuilder<T>,
  query: PaginationQueryDto,
): Promise<PaginatedResult<T>> {
  const page = query.page ?? 1;
  const limit = query.limit ?? 10;
  const sortBy = query.sortBy ?? 'createdAt';
  const sortOrder = query.sortOrder ?? 'DESC';

  qb.orderBy(`${qb.alias}.${sortBy}`, sortOrder as 'ASC' | 'DESC');
  if (sortBy !== 'updatedAt') {
    qb.addOrderBy(`${qb.alias}.updatedAt`, 'DESC');
  }
  qb.skip((page - 1) * limit).take(limit);

  const [items, totalItems] = await qb.getManyAndCount();
  const totalPages = Math.ceil(totalItems / limit) || 1;

  return {
    items,
    meta: {
      page,
      limit,
      totalItems,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    },
  };
}
