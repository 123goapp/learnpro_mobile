import { Body, Controller, Get, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from 'src/common/guards/auth.guard';
import { ApiResponseDto } from 'src/common/dto/api-response.dto';
import { AppAttestService } from '../services/app-attest.service';
import { RegisterAttestDto } from '../dtos/register-attest.dto';
import { SessionAttestDto } from '../dtos/session-attest.dto';

/**
 * 2026-06-23 — App Attest (mục 3): challenge + register. userId = token sub (AuthGuard).
 */
@ApiTags('app-attest')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('attest')
export class AppAttestController {
  constructor(private readonly service: AppAttestService) {}

  @Get('challenge')
  @ApiOperation({ summary: 'App Attest: lấy nonce challenge (1-lần, TTL ngắn)' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  async challenge(@Req() req: { user?: { sub?: string } }) {
    const data = await this.service.createChallenge(req.user?.sub ?? '');
    return { success: true, message: 'OK', data };
  }

  @Post('register')
  @ApiOperation({ summary: 'App Attest: đăng ký khóa (verify attestation Apple + lưu publicKey)' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  async register(@Req() req: { user?: { sub?: string } }, @Body() body: RegisterAttestDto) {
    const data = await this.service.register(
      req.user?.sub ?? '',
      body.keyId,
      body.attestation,
      body.challenge,
    );
    return { success: true, message: 'OK', data };
  }

  @Post('session')
  @ApiOperation({
    summary:
      'App Attest (phương án B): verify assertion → cấp attest_session_token ngắn hạn cho translate/speech',
  })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  async session(@Req() req: { user?: { sub?: string } }, @Body() body: SessionAttestDto) {
    const data = await this.service.issueSessionToken(
      req.user?.sub ?? '',
      body.keyId,
      body.assertion,
      body.challenge,
    );
    return { success: true, message: 'OK', data };
  }
}
