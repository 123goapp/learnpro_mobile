import { CoinTransactionSource } from '@modules/coin/entities/coin-transaction.entity';
import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsNumber } from 'class-validator';

export class UpdateBalanceDto {
  @ApiProperty({
    example: 50,
    description: 'Số coin cộng (+) hoặc trừ (-)',
  })
  @Transform(({ value }) => Number(value))
  @IsNumber()
  amount: number; // ✅ đổi từ balance → amount, cho phép âm để trừ coin

  @ApiProperty({
    enum: CoinTransactionSource,
    example: CoinTransactionSource.COMPLETE_ALL_TABS,
  })
  @IsEnum(CoinTransactionSource)
  source: CoinTransactionSource; // ✅ bắt buộc, để ghi transaction history đúng type
}
