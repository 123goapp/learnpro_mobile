import { Controller, Get, Param, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from 'src/common/guards/auth.guard';
import { ApiResponseDto } from 'src/common/dto/api-response.dto';
import { RankService } from '../services/rank.service';

@ApiTags('rank')
@ApiBearerAuth()
@UseGuards(AuthGuard)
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
