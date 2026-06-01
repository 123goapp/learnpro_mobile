import { Body, Controller, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { Public } from '../../../common/decorators/public.decorator';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { DeviceCategory } from '../../../common/enums/device-category.enum';
import { AuthGuard } from '../../../common/guards/auth.guard';
import { LoginDeviceDto } from '../dtos/login-device.dto';
import { LoginSocialDto } from '../dtos/login-social.dto';
import { RefreshTokenDto } from '../dtos/refresh-token.dto';
import { AuthService } from '../services/auth.service';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60 } })
  @Post('login/device')
  @ApiOperation({ summary: 'Login or register with deviceId' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  loginDevice(@Body() payload: LoginDeviceDto) {
    return this.authService.loginDevice(payload);
  }

  @Public()
  @Throttle({ default: { limit: 12, ttl: 60 } })
  @Post('login/social')
  @ApiOperation({ summary: 'Login or register with Firebase ID token' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  loginSocial(@Body() payload: LoginSocialDto) {
    return this.authService.loginSocial(payload);
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60 } })
  @Post('refresh')
  @ApiOperation({ summary: 'Refresh access token' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  refresh(@Body() payload: RefreshTokenDto) {
    return this.authService.refresh(payload);
  }

  @ApiBearerAuth()
  @UseGuards(AuthGuard)
  @Post('logout')
  @ApiOperation({ summary: 'Logout current session' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  logout(
    @Req()
    req: Request & {
      user: { sub: string; sessionId: string; deviceCategory: DeviceCategory };
    },
  ) {
    const { user } = req;
    return this.authService.logout(user.sub, user.deviceCategory, user.sessionId);
  }
}
