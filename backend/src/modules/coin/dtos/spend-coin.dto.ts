import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { CoinTransactionSource } from '../entities/coin-transaction.entity';

export class SpendCoinDto {
  @ApiProperty({ example: 'user_123' })
  @IsString()
  userId: string;

  @ApiProperty({ enum: CoinTransactionSource })
  @IsEnum(CoinTransactionSource)
  source: CoinTransactionSource;

  @ApiProperty({ required: false, example: 120 })
  @IsOptional()
  @IsNumber()
  amount?: number;

  @ApiProperty({ required: false, example: 5000 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(1)
  dedupeWindowMs?: number;
}
