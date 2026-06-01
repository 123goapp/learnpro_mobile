import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

// ========= TYPE =========
export enum DefaultPagination {
  PAGE = 1,
  PAGE_SIZE = 100,
}

export enum MessageCode {
  MSG_200 = 'MSG_200',
  MSG_400 = 'MSG_400',
  MSG_422 = 'MSG_422',
  MSG_404 = 'MSG_404',
  MSG_500 = 'MSG_500',
  MSG_502 = 'MSG_502',
}

// ========= CONSTANT =========

export const YYYYMMDD_FORMAT_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const YYYYMMDD_HHMMSS_FORMAT_REGEX = /^\d{4}-\d{2}-\d{2}\s\d{2}:\d{2}:\d{2}$/;

export const PASSWORD_REGEX = /((?=.*\d)|(?=.*\W+))(?![.\n])(?=.*[A-Z])(?=.*[a-z]).*$/;

// ========= MESSAGES =========
export const MESSAGES = {
  MSG_200: 'Success',
  MSG_401: 'Unauthorized',
  MSG_400: '<<fieldName>> does not exist. Please try again!',
  MSG_422: 'Please enter <<fieldName>>.',
  MSG_404: '404 Page Not Found.',
  MSG_500: 'Internal Server Error.\nSorry, something went wrong',
  MSG_502: 'Connection error!\nCheck your internet connection and try again.',
};

export enum ContentTypeMessageResponse {
  DELETED = 'The Document deleted',
  NOT_FOUND = 'Not found Document',
  INTERNAL = 'Something wrong',
  CONFLICT = 'Document ID already exists',
  BAD_REQUEST = 'Bad request',
  CREATED = 'Document created',
  UPDATED = 'Document updated',
  UNAUTHORIZED = 'You need to sign in before continuing',
}
