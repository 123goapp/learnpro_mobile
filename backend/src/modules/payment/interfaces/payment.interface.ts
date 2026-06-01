import { PaymentStatus } from '../../../common/enums/payment-status.enum';

export interface PaymentInfo {
  userId: string;
  paymentStatus: PaymentStatus;
  paymentUpdatedAt: Date | null;
}
