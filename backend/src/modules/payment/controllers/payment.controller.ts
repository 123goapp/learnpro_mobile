import { Body, Controller, Param, Patch, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../../../common/guards/auth.guard';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { UpdatePaymentStatusDto } from '../dtos/update-payment-status.dto';
import { PaymentService } from '../services/payment.service';

@ApiTags('payments')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('payments')
export class PaymentController {
  constructor(private readonly paymentService: PaymentService) {}

  @Patch('user/:userId/status')
  @ApiOperation({ summary: 'Update user payment status' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  updateStatus(@Param('userId') userId: string, @Body() payload: UpdatePaymentStatusDto) {
    return this.paymentService.updateStatus(userId, payload);
  }
}
