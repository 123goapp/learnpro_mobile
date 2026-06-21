import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { responseSuccess } from '@share/utils/response-schema';
import { ApiResponseDto } from '../../../common/dto/api-response.dto';
import { PaginatedResponseDto } from '../../../common/dto/paginated-response.dto';
import { AuthGuard } from '../../../common/guards/auth.guard';
import { SelfUserGuard } from '../../../common/guards/self-user.guard';
import { CreateProfileDto } from '../dtos/create-profile.dto';
import { QueryProfileDto } from '../dtos/query-profile.dto';
import { UpdateProfilePreferencesDto } from '../dtos/update-profile-preferences.dto';
import { UpdateProfileDto } from '../dtos/update-profile.dto';
import { ProfileService } from '../services/profile.service';

@ApiTags('profiles')
@ApiBearerAuth()
@UseGuards(AuthGuard)
@Controller('profiles')
export class ProfileController {
  constructor(private readonly profileService: ProfileService) {}

  @Post()
  @ApiOperation({ summary: 'Create profile' })
  @ApiResponse({ status: 201, type: ApiResponseDto })
  create(@Body() payload: CreateProfileDto) {
    return this.profileService.create(payload);
  }

  @Get()
  @ApiOperation({ summary: 'Get profiles with pagination' })
  @ApiResponse({ status: 200, type: PaginatedResponseDto })
  findAll(@Query() query: QueryProfileDto) {
    return this.profileService.findAll(query);
  }

  @Get('user/:userId')
  @ApiOperation({ summary: 'Get profile by userId' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  @UseGuards(SelfUserGuard) // P2: chỉ xem profile của CHÍNH mình (:userId === sub)
  findByUserId(@Param('userId') userId: string) {
    return this.profileService.findByUserId(userId);
  }

  @Get('user/:userId/progress')
  @ApiOperation({ summary: 'Get profile progress dashboard by userId' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  @UseGuards(SelfUserGuard) // P2: progress của CHÍNH mình
  getProgressDashboard(@Param('userId') userId: string) {
    return this.profileService.execute({ userId });
  }

  @Get('profile/:userId/settings')
  @ApiOperation({ summary: 'Get profile settings by userId' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  @UseGuards(SelfUserGuard) // P2: settings của CHÍNH mình
  getProfileSettings(@Param('userId') userId: string) {
    return this.profileService.profileUserById(userId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update profile' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  update(@Param('id') id: string, @Body() payload: UpdateProfileDto) {
    return this.profileService.update(id, payload);
  }

  @Patch('user/:userId')
  @ApiOperation({ summary: 'Update profile by userId' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  @UseGuards(SelfUserGuard) // P2: chỉ sửa profile của CHÍNH mình
  updateByUserId(@Param('userId') userId: string, @Body() payload: UpdateProfileDto) {
    return this.profileService.updateByUserId(userId, payload);
  }

  @Patch('user/:userId/preferences')
  @ApiOperation({ summary: 'Update profile preferences by userId' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  @UseGuards(SelfUserGuard) // P2: chỉ sửa preferences của CHÍNH mình
  updatePreferences(@Param('userId') userId: string, @Body() payload: UpdateProfilePreferencesDto) {
    return this.profileService.updatePreferences(userId, payload);
  }

  @Delete(':id')
  @ApiOperation({ summary: 'Delete profile' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  remove(@Param('id') id: string) {
    return this.profileService.remove(id);
  }

  @Get('words')
  @ApiOperation({ summary: 'Get word by level' })
  @ApiResponse({
    status: 200,
    description: 'List words by level',
    type: ApiResponseDto,
  })
  async getWordByLevel() {
    return responseSuccess(await this.profileService.getWordByLevel());
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get profile by id' })
  @ApiResponse({ status: 200, type: ApiResponseDto })
  findOne(@Param('id') id: string) {
    return responseSuccess(this.profileService.findOne(id));
  }
}
