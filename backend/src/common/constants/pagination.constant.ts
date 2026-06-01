export const PAGINATION_DEFAULT_PAGE = 1;
export const PAGINATION_DEFAULT_LIMIT = 10;
export const PAGINATION_MAX_LIMIT = 100;
export const PAGINATION_DEFAULT_SORT_BY = 'createdAt';
export const PAGINATION_DEFAULT_SORT_ORDER = 'DESC';
export interface IPaginationOptions {
  page: number;
  limit: number;
}

export interface IPaginationData<T> {
  data: T[];
  totalInPage: number;
  total: number;
  page: number;
  limit: number;
}

export interface IPaginationGroupData<T> {
  data: IGroupData<T>;
  total: number;
  page: number;
  limit: number;
}

export interface IGroupData<T> {
  [key: string]: T[];
}
