import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from 'src/common/guards/auth.guard';
import { SelfUserGuard } from 'src/common/guards/self-user.guard';
import { ApiResponseDto } from 'src/common/dto/api-response.dto';
import { CoinService } from '../services/coin.service';
import { SpendCoinDto } from '../dtos/spend-coin.dto';
import { CoinHistoryQueryDto } from '../dtos/coin-history-query.dto';

@ApiTags('coins')
@ApiBearerAuth()
// P2 2026-06-21: + SelfUserGuard chặn IDOR — `:id`(getCoins)/`body.userId`(spend) PHẢI = token sub.
@UseGuards(AuthGuard, SelfUserGuard)
@Controller()
export class CoinController {
  constructor(private readonly coinService: CoinService) {}

  @Get('users/:id/coins')
  @ApiOperation({ summary: 'Get user coin balance and history' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  async getCoins(@Param('id') id: string, @Query() query: CoinHistoryQueryDto) {
    const data = await this.coinService.getUserCoins(id, query);
    return {
      success: true,
      message: 'FETCH_SUCCESS',
      data,
    };
  }

  @Post('coins/spend')
  @ApiOperation({ summary: 'Spend coins' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  async spendCoins(@Body() payload: SpendCoinDto) {
    const data = await this.coinService.spendCoins(payload);
    return {
      success: true,
      message: 'UPDATE_SUCCESS',
      data,
    };
  }
}
