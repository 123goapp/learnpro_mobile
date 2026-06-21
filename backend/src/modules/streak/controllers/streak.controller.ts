import { Body, Controller, Get, Param, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from 'src/common/guards/auth.guard';
import { SelfUserGuard } from 'src/common/guards/self-user.guard';
import { StreakService } from '../services/streak.service';
import { ApiResponseDto } from 'src/common/dto/api-response.dto';
import { Request } from 'express';
import { FreezeStreakDto } from '../dtos/freeze-streak.dto';

@ApiTags('streak')
@ApiBearerAuth()
// P2 2026-06-21: + SelfUserGuard chặn IDOR — mọi route `:id`(=userId)/streak PHẢI = token sub.
@UseGuards(AuthGuard, SelfUserGuard)
@Controller('users')
export class StreakController {
  constructor(private readonly streakService: StreakService) {}

  @Get(':id/streak')
  @ApiOperation({ summary: 'Get user streak info' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  async getStreak(@Param('id') id: string) {
    const data = await this.streakService.getStreakInfo(id);
    return {
      success: true,
      message: 'FETCH_SUCCESS',
      data,
    };
  }

  // Optional: use this endpoint to record a completed session (daily login)
  @Get(':id/streak/record')
  @ApiOperation({ summary: 'Record session complete (daily login + streak)' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  async record(@Param('id') id: string, @Req() req: Request) {
    const timeZone = (req.headers['x-timezone'] as string | undefined) || undefined;
    const data = await this.streakService.recordSessionComplete(id, timeZone);
    return {
      success: true,
      message: 'UPDATE_SUCCESS',
      data,
    };
  }

  @Post(':id/streak/freeze')
  @ApiOperation({ summary: 'Freeze selected day in streak (cost 50 coins)' })
  @ApiBody({ type: FreezeStreakDto })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  async freezeNearestGap(
    @Param('id') id: string,
    @Body() payload: FreezeStreakDto,
    @Req() req: Request,
  ) {
    const timeZone = (req.headers['x-timezone'] as string | undefined) || undefined;
    const data = await this.streakService.freezeByDate(id, payload.targetDate ?? '', timeZone);
    return {
      success: true,
      message: 'UPDATE_SUCCESS',
      data,
    };
  }
}
