import { MESSAGES, MessageCode } from '../constants/common.constants';
import { formatStringObj } from './shared-function';

export interface IResponse<T> {
  message: string;
  code: number;
  data?: T;
}
export function responseError(code: MessageCode, data?: Record<string, unknown>) {
  return formatStringObj(MESSAGES[code], data);
}

export function responseSuccess<T>(data: T) {
  return { message: MESSAGES.MSG_200, code: 200, data };
}
