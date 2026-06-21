import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from 'src/common/guards/auth.guard';
import { SelfUserGuard } from 'src/common/guards/self-user.guard';
import { ApiResponseDto } from 'src/common/dto/api-response.dto';
import { RankService } from '../services/rank.service';

@ApiTags('rank')
@ApiBearerAuth()
// P2 2026-06-21: + SelfUserGuard — `GET users/:id/rank` chỉ xem rank của CHÍNH mình (:id=token sub).
@UseGuards(AuthGuard, SelfUserGuard)
@Controller('users')
export class RankController {
  constructor(private readonly rankService: RankService) {}

  @Get(':id/rank')
  @ApiOperation({ summary: 'Get user rank info' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  async getRank(@Param('id') id: string) {
    const data = await this.rankService.getRankInfo(id);
    return {
      success: true,
      message: 'FETCH_SUCCESS',
      data,
    };
  }
}
