import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { parseKey } from '../../../share/utils/aes-function';
import { appConfig } from '@configs/configs.constants';

@Injectable()
export default class AuthorizeKey implements CanActivate {
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest();
    const guard = req.headers['guard'];
    const key = req.headers['key'];
    const timestamp = req.headers['timestamps'];
    if (guard === appConfig.guardAdmin) {
      return true;
    }
    if (!key || !timestamp) {
      throw new UnauthorizedException('Missing authorization headers');
    }
    return parseKey(parseInt(timestamp, 10), key);
  }
}
