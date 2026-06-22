import { IsEnum, IsInt, IsOptional, IsUUID, Min } from 'class-validator';
import { Type } from 'class-transformer';
import { CoinTransactionSource } from '../entities/coin-transaction.entity';

/**
 * 2026-06-22 — query cho `GET /coins/reward-status`: FE hỏi "coin hoàn thành cho
 * (source, lessonId) đã được cộng chưa" một cách DETERMINISTIC (thay vì poll getCoins
 * đoán "tx mới" — vốn race với grant ở choke-point).
 */
export class RewardStatusQueryDto {
  @IsUUID()
  userId: string;

  @IsEnum(CoinTransactionSource)
  source: CoinTransactionSource;

  // Bắt buộc cho completion source; milestone (pronunciation_milestone_80) không cần (one-time/user).
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  lessonId?: number;
}
