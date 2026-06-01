import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CacheInvalidationService } from '../../../common/cache/cache-invalidation.service';
import { User } from '../../user/entities/user.entity';
import { UpdatePaymentStatusDto } from '../dtos/update-payment-status.dto';
import { PAYMENT_MESSAGE } from '../const/payment.const';
import { PaymentInfo } from '../interfaces/payment.interface';

@Injectable()
export class PaymentService {
  constructor(
    @InjectRepository(User) private readonly userRepository: Repository<User>,
    private readonly cacheInvalidation: CacheInvalidationService,
  ) {}

  async updateStatus(userId: string, payload: UpdatePaymentStatusDto) {
    const user = await this.userRepository.findOne({ where: { id: userId } });
    if (!user) {
      throw new NotFoundException(PAYMENT_MESSAGE.USER_NOT_FOUND);
    }

    user.paymentStatus = payload.status;
    user.paymentUpdatedAt = new Date();
    user.paymentExpiredAt = payload.expiredAt;

    await this.userRepository.save(user);
    await this.cacheInvalidation.invalidateUserAggregates(userId);

    const data: PaymentInfo = {
      userId: user.id,
      paymentStatus: user.paymentStatus,
      paymentUpdatedAt: user.paymentUpdatedAt ?? null,
    };

    return {
      success: true,
      message: PAYMENT_MESSAGE.UPDATE_STATUS_SUCCESS,
      data,
    };
  }
}
